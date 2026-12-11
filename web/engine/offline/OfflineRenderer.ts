/**
 * Offline (frame by frame) renderer: the play page's picture at a fixed frame rate, for export. It owns its own Pixi application, model
 * library, Stage and Player (run it on a page of its own: a second Live2D model set in the editor's page would share its Cubism heap).
 *
 * Every output frame: the Player's clock is set to the frame's time, the ticker is advanced by exactly one frame interval, a scene entry
 * (loading, transition snapshot, physics settle) is awaited instead of dropping frames, started motions are awaited, then the stage is
 * rendered and composited with the overlays (dialogue, place banner, optional HUD marks) on a 2D canvas.
 * Audio is mixed separately from the compiled BGM / SE / voice schedule (see `shared/export/plan.ts`), chunk by chunk.
 */
import { Application } from 'pixi.js';
import type { Project } from '@shared/schema/project';
import type { VoiceEvent } from '@shared/timeline/types';
import {
  bgmClipEnd, bgmGainAt, frameAt, outputSize, planAudio, planExport, seededRandom, voiceMouthAt, type AudioPlan, type ExportPlan,
} from '@shared/export/plan';
import { AudioEngine } from '../AudioEngine';
import { ModelLibrary } from '../ModelLibrary';
import { Player } from '../Player';
import { STAGE_H, Stage } from '../Stage';
import { ensureRuntime } from '../runtime';
import { paintOverlay } from './overlayPaint';

export interface OfflineOptions {
  project: Project;
  cubismCoreUrl: string;
  cubismMemoryMB?: number | undefined;
  /** Scenes to export (consecutive ones play as one stretch); empty / missing = all. */
  sceneIds?: readonly string[] | null | undefined;
  /** Output rows (even): 720 or 1080. */
  height: number;
  fps: number;
  /** The original's wide frame (1920:890) instead of 16:9. */
  wide?: boolean | undefined;
  /** Draw the menu button and the auto-play mark. */
  hud?: boolean | undefined;
  /** Volume of recorded lines (0..1), as set in the player. */
  voiceVolume?: number | undefined;
  /** Seed of the pseudo-random numbers used while rendering (blinks): the same seed gives the same frames. */
  seed?: number | undefined;
}

export interface OfflineFrame {
  /** The composited frame (the same canvas every time: use it before asking for the next frame). */
  canvas: HTMLCanvasElement;
  index: number;
  /** Output time of the frame, microseconds. */
  timestampUs: number;
  durationUs: number;
  /** Project time it shows (seconds). */
  t: number;
  sceneTitle: string;
}

export const AUDIO_RATE = 48000;

export class OfflineRenderer {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly plan: ExportPlan;
  readonly audio: AudioPlan;
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private index = 0;
  private clock = 0;
  private disposed = false;
  private readonly voices = new Map<string, AudioBuffer>();
  private readonly sounds = new Map<string, AudioBuffer | null>();
  private readonly randomBefore = Math.random;
  private mouth = { key: '', level: 0 };

  private constructor(
    private readonly app: Application,
    private readonly stage: Stage,
    private readonly player: Player,
    private readonly library: ModelLibrary,
    private readonly opts: OfflineOptions,
    private readonly speakerOf: (castId: string | null) => { name: string; color: string } | null,
    size: { width: number; height: number },
  ) {
    this.width = size.width;
    this.height = size.height;
    this.fps = opts.fps;
    this.plan = planExport(player.compiled, opts.fps, opts.sceneIds);
    this.audio = planAudio(player.compiled, this.plan);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.ctx = this.canvas.getContext('2d', { alpha: false })!;
  }

  static async open(opts: OfflineOptions): Promise<OfflineRenderer> {
    const size = outputSize(opts.height, opts.wide === true);
    await ensureRuntime(opts.cubismCoreUrl, opts.cubismMemoryMB);
    if (opts.seed !== undefined) Math.random = seededRandom(opts.seed);
    const app = new Application();
    await app.init({
      width: Math.round(STAGE_H * size.aspect), height: STAGE_H, resolution: size.resolution, background: 0x000000,
      antialias: true, preserveDrawingBuffer: true, autoStart: false, sharedTicker: false,
    });
    app.ticker.stop();
    app.ticker.lastTime = 0;
    const library = await ModelLibrary.create(opts.cubismCoreUrl, app.ticker, opts.cubismMemoryMB);
    const catalog = await library.catalog();
    const stage = new Stage(app, library, size.aspect);
    stage.lockQuality = true;
    // the realtime audio engine is never started: the export mixes its audio itself
    const player = await Player.create(stage, library, new AudioEngine(), opts.project);
    const speakerOf = (castId: string | null) => {
      const cast = opts.project.cast.find((c) => c.id === castId);
      if (!cast) return null;
      return { name: cast.displayName, color: catalog.characters.find((c) => c.key === cast.characterKey)?.color ?? '#8a93a6' };
    };
    const r = new OfflineRenderer(app, stage, player, library, opts, speakerOf, size);
    if (r.audio.voice.length > 0) await r.loadVoices();
    await r.loadSounds();
    await document.fonts.ready;
    return r;
  }

  get frameCount(): number {
    return this.plan.frameCount;
  }

  /** Output length in seconds. */
  get duration(): number {
    return this.plan.duration;
  }

  /** Models drawn as stand-ins (no Cubism 2 runtime), by name: the export shows them as the player does. */
  unavailableModels(): string[] {
    return [...new Set(this.library.unavailableModels().map((m) => this.library.nameOf(m.id)))];
  }

  /** Render the next frame, or null after the last. */
  async next(): Promise<OfflineFrame | null> {
    if (this.disposed) throw new Error('offline renderer disposed');
    const i = this.index;
    const at = frameAt(this.plan, i);
    if (!at) return null;
    const p = this.player;
    if (at.first) {
      // a stretch starts like a jump of the player (scene loaded, physics settled), then plays on sequentially
      await p.startOffline(at.t, this.voiceMouth);
    } else {
      p.stepTo(at.t);
      this.clock += 1000 / this.fps;
      this.app.ticker.update(this.clock);
      await p.whenIdle();
    }
    await this.stage.whenSettled();
    this.app.render();
    const state = p.state;
    const ctx = this.ctx;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.drawImage(this.app.canvas as HTMLCanvasElement, 0, 0, this.width, this.height);
    if (state) paintOverlay(ctx, state, this.speakerOf, this.width, this.height, { hud: this.opts.hud === true });
    this.index++;
    const us = (k: number) => Math.round((k * 1e6) / this.fps);
    return {
      canvas: this.canvas,
      index: i,
      timestampUs: us(i),
      durationUs: us(i + 1) - us(i),
      t: at.t,
      sceneTitle: state ? (p.compiled.scenes[state.sceneIndex]?.title ?? '') : '',
    };
  }

  /** Mouth opening of a voiced line from its decoded recording (null past its end: the text-based mouth goes on). */
  private readonly voiceMouth = (ev: VoiceEvent, t: number): number | null => {
    const buf = this.voices.get(ev.url);
    const off = t - ev.at;
    const key = `${ev.beatId}|${ev.url}`;
    if (key !== this.mouth.key) this.mouth = { key, level: 0 };
    if (!buf || off < 0 || off >= buf.duration) return null;
    this.mouth.level = voiceMouthAt(buf.getChannelData(0), buf.sampleRate, off, this.mouth.level);
    return this.mouth.level;
  };

  private async decode(url: string): Promise<AudioBuffer> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`audio ${url}: HTTP ${res.status}`);
    const data = await res.arrayBuffer();
    return new OfflineAudioContext(2, 1, AUDIO_RATE).decodeAudioData(data);
  }

  private async loadVoices(): Promise<void> {
    for (const url of new Set(this.audio.voice.map((v) => v.url))) {
      try {
        this.voices.set(url, await this.decode(url));
      } catch (e) {
        console.warn(`voice ${url} failed`, e);
      }
    }
  }

  /** Decoded BGM / SE file of an audio asset (null when it is not in the library or fails to load: it is left out, as the player would). */
  private async sound(assetId: string): Promise<AudioBuffer | null> {
    if (!this.sounds.has(assetId)) {
      const url = (await this.library.catalog()).audio.find((a) => a.id === assetId)?.url ?? null;
      let buf: AudioBuffer | null = null;
      if (url) {
        try {
          buf = await this.decode(url);
        } catch (e) {
          console.warn(`audio ${assetId} failed`, e);
        }
      } else console.warn(`audio asset "${assetId}" is not in the audio library`);
      this.sounds.set(assetId, buf);
    }
    return this.sounds.get(assetId) ?? null;
  }

  private audible = false;

  /** Decode every BGM / SE the output uses, up front; the output has sound only when at least one recording could be loaded. */
  private async loadSounds(): Promise<void> {
    if (this.audio.empty) return;
    const ids = new Set([...this.audio.bgm.map((c) => c.assetId), ...this.audio.se.map((e) => e.assetId)]);
    let any = this.voices.size > 0;
    for (const id of ids) if (await this.sound(id)) any = true;
    this.audible = any;
  }

  /** True when the output has sound (otherwise it gets no audio track: a project whose music is not in the library stays silent). */
  get hasAudio(): boolean {
    return this.audible;
  }

  /**
   * Mix `[start, start + seconds)` of the output's audio (stereo, AUDIO_RATE). Chunks can be rendered one after another and joined: every
   * source is placed by absolute output time, so a sound that spans a chunk boundary continues in the next chunk.
   */
  async renderAudioChunk(start: number, seconds: number): Promise<AudioBuffer> {
    const length = Math.max(1, Math.round(seconds * AUDIO_RATE));
    const end = start + length / AUDIO_RATE;
    const ctx = new OfflineAudioContext(2, length, AUDIO_RATE);
    const place = (buf: AudioBuffer, at: number, gain: GainNode, opts: { loop?: boolean; until?: number } = {}) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = opts.loop === true;
      src.connect(gain);
      const rel = at - start;
      if (rel >= 0) src.start(rel);
      else {
        const into = -rel;
        if (!src.loop && into >= buf.duration) return;
        src.start(0, src.loop ? into % buf.duration : into);
      }
      if (opts.until !== undefined) src.stop(Math.max(0, opts.until - start));
    };
    for (const clip of this.audio.bgm) {
      if (clip.at >= end || bgmClipEnd(clip) <= start) continue;
      const buf = await this.sound(clip.assetId);
      if (!buf) continue;
      const gain = ctx.createGain();
      // the envelope sampled at 200 Hz (fades of 1.5 s and a 0.1 s volume time constant are smooth at that rate)
      const n = Math.max(2, Math.ceil((end - start) * 200) + 1);
      const curve = new Float32Array(n);
      for (let k = 0; k < n; k++) curve[k] = bgmGainAt(clip, start + ((end - start) * k) / (n - 1));
      gain.gain.setValueCurveAtTime(curve, 0, end - start);
      gain.connect(ctx.destination);
      place(buf, clip.at, gain, { loop: true, until: Math.min(end, bgmClipEnd(clip)) });
    }
    for (const e of this.audio.se) {
      if (e.at >= end) continue;
      const buf = await this.sound(e.assetId);
      if (!buf || e.at + buf.duration <= start) continue;
      const gain = ctx.createGain();
      gain.gain.value = e.volume;
      gain.connect(ctx.destination);
      place(buf, e.at, gain);
    }
    const vol = Math.min(1, Math.max(0, this.opts.voiceVolume ?? 1));
    for (const v of this.audio.voice) {
      if (v.at >= end || v.until <= start) continue;
      const buf = this.voices.get(v.url);
      if (!buf) continue;
      const gain = ctx.createGain();
      gain.gain.value = vol;
      gain.connect(ctx.destination);
      place(buf, v.at, gain, { until: Math.min(end, v.until) });
    }
    return ctx.startRendering();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    Math.random = this.randomBefore;
    this.player.dispose();
    this.stage.destroy();
    this.app.destroy(true, { children: true });
  }
}
