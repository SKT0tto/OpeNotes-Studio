import { describe, expect, it } from 'vitest';
import {
  BGM_FADE_SECONDS, bgmClipEnd, bgmGainAt, frameAt, outputSize, planAudio, planExport, seededRandom, voiceMouthAt, type BgmClip,
} from '../../shared/export/plan';
import { compileProject } from '../../shared/timeline/compile';
import type { CompiledProject } from '../../shared/timeline/types';
import { fakeContext, miniProject } from './helpers/synthetic';

type Stub = Pick<CompiledProject, 'scenes' | 'duration' | 'bgm' | 'se' | 'voice'>;
/** Scenes back to back of the given lengths; each has one beat covering it. */
function stub(lengths: number[], extra: Partial<Stub> = {}): Stub {
  let t = 0;
  const scenes = lengths.map((len, i) => {
    const s = { id: `s${i}`, title: `S${i}`, start: t, end: t + len, beats: [{ id: `b${i}`, start: t, end: t + len }] };
    t += len;
    return s;
  });
  return { scenes: scenes as unknown as CompiledProject['scenes'], duration: t, bgm: [], se: [], ...extra };
}

describe('planExport', () => {
  it('covers the whole project with round(duration * fps) frames', () => {
    const p = planExport(stub([4, 6.02]), 30);
    expect(p.segments).toHaveLength(1);
    expect(p.frameCount).toBe(Math.round(10.02 * 30));
    expect(p.duration).toBeCloseTo(p.frameCount / 30, 9);
    expect(Math.abs(p.duration - 10.02)).toBeLessThanOrEqual(1 / 30);
  });

  it('merges consecutive chosen scenes and joins separate stretches back to back', () => {
    const p = planExport(stub([2, 3, 4, 5]), 30, ['s0', 's1', 's3']);
    expect(p.segments.map((g) => [g.start, g.end, g.fromScene, g.toScene, g.firstFrame, g.frames])).toEqual([
      [0, 5, 0, 2, 0, 150],
      [9, 14, 3, 4, 150, 150],
    ]);
    expect(p.frameCount).toBe(300);
    expect(p.segments[1]!.outStart).toBe(5);
  });

  it('ignores unknown scene ids and gives nothing when nothing chosen exists', () => {
    expect(planExport(stub([2, 3]), 30, ['nope']).frameCount).toBe(0);
    expect(planExport(stub([2, 3]), 30, []).frameCount).toBe(150);
  });

  it('frameAt walks the frames at 1/fps steps and marks segment starts', () => {
    const p = planExport(stub([2, 3, 4]), 60, ['s0', 's2']);
    expect(frameAt(p, 0)).toEqual({ segment: 0, t: 0, first: true });
    expect(frameAt(p, 1)!.t).toBeCloseTo(1 / 60, 12);
    expect(frameAt(p, 119)!.first).toBe(false);
    expect(frameAt(p, 120)).toEqual({ segment: 1, t: 5, first: true });
    expect(frameAt(p, 121)!.t).toBeCloseTo(5 + 1 / 60, 12);
    expect(frameAt(p, p.frameCount)).toBeNull();
    expect(frameAt(p, -1)).toBeNull();
  });

  it('matches the duration of a compiled project', () => {
    const c = compileProject(miniProject(), fakeContext(['mA', 'mB'], ['bg1']));
    for (const fps of [30, 60]) {
      const p = planExport(c, fps);
      expect(p.frameCount).toBe(Math.round(c.duration * fps));
      expect(Math.abs(p.duration - c.duration)).toBeLessThanOrEqual(0.5 / fps + 1e-9);
    }
  });
});

describe('planAudio', () => {
  it('turns BGM keys into clips: same track only changes volume, a new track cross-fades, null fades out', () => {
    const c = stub([10, 10], {
      bgm: [
        { at: 0, assetId: 'a', volume: 0.8 },
        { at: 4, assetId: 'a', volume: 0.4 },
        { at: 8, assetId: 'b', volume: 0.6 },
        { at: 15, assetId: null, volume: 0 },
      ],
    });
    const a = planAudio(c, planExport(c, 30));
    expect(a.bgm).toEqual([
      { assetId: 'a', at: 0, until: 8, fadeOut: true, volume: 0.8, changes: [{ at: 4, volume: 0.4 }] },
      { assetId: 'b', at: 8, until: 15, fadeOut: true, volume: 0.6, changes: [] },
    ]);
    expect(a.empty).toBe(false);
  });

  it('starts a later stretch with the BGM in effect there, in output time', () => {
    const c = stub([5, 5, 5], { bgm: [{ at: 0, assetId: 'a', volume: 1 }], se: [{ at: 12, assetId: 'door', volume: 0.5 }, { at: 3, assetId: 'x', volume: 1 }] });
    const a = planAudio(c, planExport(c, 30, ['s0', 's2']));
    expect(a.bgm.map((x) => [x.at, x.until, x.fadeOut])).toEqual([[0, 5, false], [5, 10, false]]);
    expect(a.se).toEqual([{ assetId: 'x', at: 3, volume: 1 }, { assetId: 'door', at: 7, volume: 0.5 }]);
  });

  it('cuts a voice line at the end of its beat and keeps the speaker', () => {
    const c = stub([3, 3], { voice: [{ at: 0, beatId: 'b0', speakerId: 'c1', url: '/v/1.wav', seconds: 5 }, { at: 3, beatId: 'b1', speakerId: 'c2', url: '/v/2.wav', seconds: 1 }] });
    const a = planAudio(c, planExport(c, 30));
    expect(a.voice).toEqual([
      { url: '/v/1.wav', at: 0, until: 3, beatId: 'b0', speakerId: 'c1' },
      { url: '/v/2.wav', at: 3, until: 6, beatId: 'b1', speakerId: 'c2' },
    ]);
  });

  it('is empty when nothing would be heard', () => {
    const c = stub([3], { bgm: [{ at: 0, assetId: null, volume: 0 }] });
    expect(planAudio(c, planExport(c, 30)).empty).toBe(true);
  });
});

describe('bgmGainAt', () => {
  const clip: BgmClip = { assetId: 'a', at: 2, until: 10, fadeOut: true, volume: 0.8, changes: [{ at: 6, volume: 0.2 }] };
  it('fades in linearly over the fade time', () => {
    expect(bgmGainAt(clip, 1)).toBe(0);
    expect(bgmGainAt(clip, 2 + BGM_FADE_SECONDS / 2)).toBeCloseTo(0.4, 9);
    expect(bgmGainAt(clip, 5)).toBeCloseTo(0.8, 9);
  });
  it('approaches a new volume with a 0.1 s time constant', () => {
    expect(bgmGainAt(clip, 6)).toBeCloseTo(0.8, 9);
    expect(bgmGainAt(clip, 6.1)).toBeCloseTo(0.2 + 0.6 * Math.exp(-1), 6);
    expect(bgmGainAt(clip, 9)).toBeCloseTo(0.2, 6);
  });
  it('fades out linearly from the value it had, then stays silent', () => {
    const v = bgmGainAt(clip, 10);
    expect(bgmGainAt(clip, 10 + BGM_FADE_SECONDS / 2)).toBeCloseTo(v / 2, 6);
    expect(bgmGainAt(clip, bgmClipEnd(clip))).toBeCloseTo(0, 9);
    expect(bgmGainAt(clip, 20)).toBe(0);
  });
  it('holds the volume to the cut when the stretch ends without a fade', () => {
    const cut = { ...clip, fadeOut: false, changes: [] };
    expect(bgmGainAt(cut, 12)).toBeCloseTo(0.8, 9);
    expect(bgmClipEnd(cut)).toBe(10);
  });
});

describe('voiceMouthAt', () => {
  it('opens fast on a loud recording and closes slower on silence', () => {
    const rate = 48000;
    const loud = new Float32Array(rate).fill(0.2);
    const open = voiceMouthAt(loud, rate, 0.5, 0);
    expect(open).toBeCloseTo(0.6, 6); // target 1 (rms 0.2), 60 % of the way
    const silent = new Float32Array(rate);
    expect(voiceMouthAt(silent, rate, 0.5, 1)).toBeCloseTo(0.7, 6);
  });
});

describe('seededRandom', () => {
  it('repeats with the same seed and stays in [0, 1)', () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    const xs = Array.from({ length: 50 }, () => a());
    expect(Array.from({ length: 50 }, () => b())).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(seededRandom(8)()).not.toBe(xs[0]);
  });
});

describe('outputSize', () => {
  it('gives even sizes at the player aspect', () => {
    expect(outputSize(1080, false)).toMatchObject({ width: 1920, height: 1080, resolution: 1.5 });
    expect(outputSize(720, false)).toMatchObject({ width: 1280, height: 720, resolution: 1 });
    const wide = outputSize(1080, true);
    expect(wide.width % 2).toBe(0);
    expect(Math.abs(wide.width - 1553 * 1.5)).toBeLessThanOrEqual(1);
    expect(wide.aspect).toBeCloseTo(1920 / 890, 12);
    expect(outputSize(720, true).width % 2).toBe(0);
    expect(() => outputSize(1081, false)).toThrow();
  });
});
