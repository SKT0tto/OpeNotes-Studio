/**
 * Pure planning for offline (frame by frame) rendering: which stretches of project time are exported, the time of every output frame,
 * and the audio of the output (BGM / SE / voice) as a schedule in output seconds. Deterministic; no browser APIs.
 */
import type { CompiledProject } from '../timeline/types';

/** One contiguous stretch of project time, rendered as a block of output frames. */
export interface ExportSegment {
  /** Project seconds. */
  start: number;
  end: number;
  /** First scene index of the stretch, and one past the last. */
  fromScene: number;
  toScene: number;
  /** First output frame of the stretch, and how many frames it has. */
  firstFrame: number;
  frames: number;
  /** Output seconds where the stretch starts (= firstFrame / fps). */
  outStart: number;
}

export interface ExportPlan {
  fps: number;
  segments: ExportSegment[];
  frameCount: number;
  /** Output length in seconds (frameCount / fps). */
  duration: number;
}

/**
 * The stretches to export: every scene when `sceneIds` is empty / missing, otherwise the chosen scenes, consecutive ones merged into one
 * stretch (so the transitions between them play as in the player). Unknown ids are ignored; nothing chosen that exists gives no segments.
 */
export function planExport(compiled: Pick<CompiledProject, 'scenes' | 'duration'>, fps: number, sceneIds?: readonly string[] | null): ExportPlan {
  if (!(fps > 0)) throw new Error(`fps must be positive (got ${fps})`);
  const n = compiled.scenes.length;
  const want = sceneIds && sceneIds.length > 0 ? new Set(sceneIds) : null;
  const picked = compiled.scenes.map((s) => !want || want.has(s.id));
  const segments: ExportSegment[] = [];
  let frame = 0;
  for (let i = 0; i < n; i++) {
    if (!picked[i] || (i > 0 && picked[i - 1])) continue;
    let j = i;
    while (j + 1 < n && picked[j + 1]) j++;
    const start = compiled.scenes[i]!.start;
    const end = j + 1 < n ? compiled.scenes[j + 1]!.start : Math.max(compiled.scenes[j]!.end, compiled.duration);
    const frames = Math.max(0, Math.round((end - start) * fps));
    if (frames > 0) segments.push({ start, end, fromScene: i, toScene: j + 1, firstFrame: frame, frames, outStart: frame / fps });
    frame += frames;
  }
  return { fps, segments, frameCount: frame, duration: frame / fps };
}

/** Where output frame `index` comes from: its segment and the project time it shows. */
export function frameAt(plan: ExportPlan, index: number): { segment: number; t: number; first: boolean } | null {
  if (index < 0 || index >= plan.frameCount) return null;
  for (let s = 0; s < plan.segments.length; s++) {
    const g = plan.segments[s]!;
    if (index < g.firstFrame + g.frames) {
      const k = index - g.firstFrame;
      return { segment: s, t: Math.min(g.end, g.start + k / plan.fps), first: k === 0 };
    }
  }
  return null;
}

/** Project time -> output time inside a segment. */
const toOut = (g: ExportSegment, t: number) => g.outStart + (t - g.start);

/** A BGM stretch in output seconds: plays its file from the beginning (looped), fades in, follows volume changes, fades out. */
export interface BgmClip {
  assetId: string;
  /** Output seconds: the cross-fade in starts here. */
  at: number;
  /** Output seconds: the fade out starts here (the next BGM, silence, or the end of the segment). */
  until: number;
  /** Fade out at `until` (false when the segment simply ends there: the output cuts). */
  fadeOut: boolean;
  volume: number;
  /** Later volume changes of the same track (output seconds), approached with a 0.1 s time constant as in the player. */
  changes: Array<{ at: number; volume: number }>;
}

export interface AudioPlan {
  bgm: BgmClip[];
  se: Array<{ assetId: string; at: number; volume: number }>;
  /** Voice-over lines: start at `at`, cut at `until` (the end of the beat, as the player stops a line when its beat is left). */
  voice: Array<{ url: string; at: number; until: number; beatId: string; speakerId: string }>;
  /** True when nothing would be heard (the output gets no audio track). */
  empty: boolean;
}

export const BGM_FADE_SECONDS = 1.5;
export const BGM_VOLUME_TAU = 0.1;

/**
 * The output's audio, following the player's rules: the BGM in effect at a moment is the last BGM key at or before it; a different track
 * cross-fades over BGM_FADE_SECONDS and starts from its beginning; the same track only changes volume. Each segment starts like a jump in
 * the player (the BGM in effect fades in from the segment start). SE fire at their time; a voice line plays from its beat's start and is
 * cut when the beat ends.
 */
export function planAudio(compiled: Pick<CompiledProject, 'bgm' | 'se' | 'voice' | 'scenes'>, plan: ExportPlan): AudioPlan {
  const bgm: BgmClip[] = [];
  const se: AudioPlan['se'] = [];
  const voice: AudioPlan['voice'] = [];
  const keys = [...compiled.bgm].sort((a, b) => a.at - b.at);
  const beatEnd = new Map<string, number>();
  for (const sc of compiled.scenes) for (const b of sc.beats) beatEnd.set(b.id, b.end);
  for (const g of plan.segments) {
    const segEnd = g.start + g.frames / plan.fps;
    // BGM: walk the keys in effect over [start, segEnd)
    let cur: BgmClip | null = null;
    let curId: string | null = null;
    const effective = keys.filter((k) => k.at <= g.start + 1e-9).pop() ?? null;
    const events = [...(effective ? [{ ...effective, at: g.start }] : []), ...keys.filter((k) => k.at > g.start + 1e-9 && k.at < segEnd)];
    for (const k of events) {
      const at = toOut(g, k.at);
      if (k.assetId === curId) {
        if (cur) cur.changes.push({ at, volume: k.volume });
        continue;
      }
      if (cur) {
        cur.until = at;
        cur.fadeOut = true;
      }
      curId = k.assetId;
      cur = k.assetId ? { assetId: k.assetId, at, until: toOut(g, segEnd), fadeOut: false, volume: k.volume, changes: [] } : null;
      if (cur) bgm.push(cur);
    }
    for (const e of compiled.se) if (e.at > g.start - 1e-9 && e.at < segEnd) se.push({ assetId: e.assetId, at: toOut(g, e.at), volume: e.volume });
    for (const v of compiled.voice ?? []) {
      const end = Math.min(segEnd, beatEnd.get(v.beatId) ?? v.at + v.seconds);
      if (v.at < g.start - 1e-9 || v.at >= segEnd || end <= v.at) continue;
      voice.push({ url: v.url, at: toOut(g, v.at), until: toOut(g, end), beatId: v.beatId, speakerId: v.speakerId });
    }
  }
  const audible = bgm.some((c) => c.volume > 0 || c.changes.some((x) => x.volume > 0)) || se.some((e) => e.volume > 0) || voice.length > 0;
  return { bgm, se, voice, empty: !audible };
}

/** Mouth opening from a voice recording, like `AudioEngine.voiceMouth`: RMS over the 1024 samples before `offset`, smoothed against `prev`. */
export function voiceMouthAt(samples: Float32Array, sampleRate: number, offset: number, prev: number): number {
  const end = Math.min(samples.length, Math.max(0, Math.round(offset * sampleRate)));
  const start = Math.max(0, end - 1024);
  let sum = 0;
  for (let i = start; i < end; i++) sum += samples[i]! * samples[i]!;
  const rms = Math.sqrt(sum / 1024);
  const target = Math.min(1, Math.max(0, (rms - 0.015) * 7));
  return prev + (target - prev) * (target > prev ? 0.6 : 0.3);
}

/** A seeded pseudo-random generator (mulberry32): the same seed gives the same sequence (blinks of an export are reproducible). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The play page's frames: the editor's 16:9 and the original game's wide frame (reference frames are 1920x890). */
export const EXPORT_ASPECTS = { standard: 16 / 9, wide: 1920 / 890 } as const;

/**
 * Pixel size of the output at `height` rows. The stage keeps the player's exact aspect (so compositions are the same as on the play
 * page); the output width is the stage's pixel width rounded to an even number (H.264 4:2:0), at most one pixel of difference.
 */
export function outputSize(height: number, wide: boolean): { width: number; height: number; aspect: number; resolution: number } {
  if (height % 2 !== 0) throw new Error(`height must be even (got ${height})`);
  const aspect = wide ? EXPORT_ASPECTS.wide : EXPORT_ASPECTS.standard;
  const resolution = height / 720;
  const width = 2 * Math.round((Math.round(720 * aspect) * resolution) / 2);
  return { width, height, aspect, resolution };
}

/**
 * Gain of a BGM clip at output time `t`, as the player's WebAudio graph shapes it: a linear fade in from 0 over BGM_FADE_SECONDS, volume
 * changes approached exponentially (time constant BGM_VOLUME_TAU), and, when the clip is replaced, a linear fade out from the value it
 * had over BGM_FADE_SECONDS. 0 before the clip and after its fade out.
 */
export function bgmGainAt(clip: BgmClip, t: number): number {
  if (t < clip.at) return 0;
  const held = (x: number): number => {
    let linear = true;
    let from = clip.at;
    let start = 0;
    let target = clip.volume;
    const valueAt = (y: number) => (linear ? Math.min(1, (y - clip.at) / BGM_FADE_SECONDS) * clip.volume : target + (start - target) * Math.exp(-(y - from) / BGM_VOLUME_TAU));
    for (const c of clip.changes) {
      if (c.at > x) break;
      start = valueAt(c.at);
      from = c.at;
      target = c.volume;
      linear = false;
    }
    return valueAt(x);
  };
  if (!clip.fadeOut || t < clip.until) return held(Math.min(t, clip.until));
  return Math.max(0, held(clip.until) * (1 - (t - clip.until) / BGM_FADE_SECONDS));
}

/** Output seconds after which a BGM clip is silent for good. */
export const bgmClipEnd = (clip: BgmClip): number => (clip.fadeOut ? clip.until + BGM_FADE_SECONDS : clip.until);
