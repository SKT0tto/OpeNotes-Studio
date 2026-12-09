/**
 * Player: owns the logical clock and drives the Stage from the pure pipeline compile -> evaluate(t).
 * play / pause / seek / rate; scene entry (preload, transition snapshot); manual or automatic line advance;
 * BGM / SE; physics settle after seeks.
 */
import type { Project } from '@shared/schema/project';
import { compileProject } from '@shared/timeline/compile';
import { evaluate } from '@shared/timeline/evaluate';
import type { CompiledBeat, CompiledProject, RenderState, VoiceEvent } from '@shared/timeline/types';
import type { Ticker } from 'pixi.js';
import type { AudioEngine } from './AudioEngine';
import type { ModelLibrary } from './ModelLibrary';
import { stageSceneOf, type Stage } from './Stage';
import type { Calibration } from '@shared/schema/calibration';
import type { Pt } from '@shared/staging/world';

/** Scenes closer than this to their end start preloading the next scene. */
const PREFETCH_SECONDS = 5;
/** Physics catch-up after a seek / scene entry. */
const SETTLE_SECONDS = 0.5;
/** While playing, React-facing listeners (`subscribeSlow`) fire this often: the UI follows the playhead at 2 commits per second. */
const SLOW_MS = 500;

export interface PlayerListener {
  (state: RenderState, player: Player): void;
}

/** Model ids and background ids a project can ever show (for preloading and calibration). */
export function projectResources(project: Project): { models: string[]; backgrounds: string[] } {
  const models = new Set<string>();
  const backgrounds = new Set<string>();
  for (const s of project.scenes) {
    backgrounds.add(s.background.assetId);
    for (const tr of s.tracks) if (tr.channel === 'background') tr.keys.forEach((k) => backgrounds.add(k.value.assetId));
    Object.values(s.wardrobe).forEach((w) => models.add(w.modelId));
    for (const tr of s.tracks) if (tr.channel === 'costume') tr.keys.forEach((k) => models.add(k.value.modelId));
  }
  return { models: [...models], backgrounds: [...backgrounds] };
}

export class Player {
  compiled: CompiledProject;
  project: Project;
  t = 0;
  rate = 1;
  /** Automatic line advance. When off, playback holds at the end of every text line until `advance()`. */
  auto = true;
  /** True while a scene is loading or a seek is being prepared: the clock is paused. */
  busy = false;
  private playing = false;
  private waiting = false;
  private sceneIdx = -1;
  private dirty = true;
  private pendingSeek: number | null = null;
  /** The next scene entry is a re-entry after an edit (everything is already loaded): keep showing the last frame, never a black one. */
  private keepVisible = false;
  private prefetched = new Set<number>();
  private lastState: RenderState | null = null;
  private readonly listeners = new Set<PlayerListener>();
  /** React-side listeners: called on every drawn frame while paused, but at most every SLOW_MS while playing (see `subscribeSlow`). */
  private readonly slowListeners = new Set<PlayerListener>();
  private lastSlow = 0;
  private readonly tickFn: (t: Ticker) => void;
  private bgmKey = '';
  /** Audio stays untouched until the first user-initiated play (browser autoplay policy). */
  private audioOn = false;
  private voiceKey = '';
  /** Bumped by every seek: a voice line that is playing restarts from the new position. */
  private seekEpoch = 0;
  private voiceRate = 1;
  /** `seekEpoch` as of the previous voice sync: tells a line the clock just reached from a line a seek landed on. */
  private voiceEpochSeen = 0;
  /** The voiced line whose text a click has already completed (the clock and the voice carry on; the next click moves to the next line). */
  private revealedBeat: string | null = null;
  /**
   * Offline rendering (export): the clock follows `target` (set per output frame by `stepTo`) instead of the ticker's delta, the
   * realtime audio is never touched (the export mixes BGM / SE / voice itself) and the mouth of a voiced line comes from `mouth`.
   */
  private offline: { target: number; mouth: ((ev: VoiceEvent, t: number) => number | null) | null } | null = null;

  private constructor(
    private readonly stage: Stage,
    private readonly library: ModelLibrary,
    private readonly audio: AudioEngine,
    project: Project,
    compiled: CompiledProject,
  ) {
    this.project = project;
    this.compiled = compiled;
    this.tickFn = (tk) => this.tick(tk.deltaMS / 1000);
    stage.app.ticker.add(this.tickFn);
  }

  static async create(stage: Stage, library: ModelLibrary, audio: AudioEngine, project: Project): Promise<Player> {
    const res = projectResources(project);
    const ctx = { ...(await library.compileContext(res.models, res.backgrounds)), aspect: stage.aspect };
    const player = new Player(stage, library, audio, project, compileProject(project, ctx));
    await player.seek(0);
    return player;
  }

  /**
   * Swap in an edited project: recompile and redraw the current time. Returns false when nothing visible changed
   * (e.g. only the title). Throws, leaving the old project in place, when the new project cannot be compiled.
   */
  async reload(project: Project): Promise<boolean> {
    const res = projectResources(project);
    const ctx = { ...(await this.library.compileContext(res.models, res.backgrounds)), aspect: this.stage.aspect };
    const compiled = compileProject(project, ctx);
    this.project = project;
    if (JSON.stringify(compiled) === JSON.stringify(this.compiled)) return false;
    this.compiled = compiled;
    this.prefetched.clear();
    // Re-enter the scene only when what must be loaded changed (background, models, motions); other edits just redraw.
    const now = compiled.scenes[this.sceneIdx];
    if (!now || JSON.stringify(stageSceneOf(now)) !== JSON.stringify(this.stage.sceneInfo)) {
      if (now && this.sceneIdx >= 0) {
        // New costume / background / motions: load them while the previous frame stays on screen, then swap without hiding the scene.
        await this.stage.prepare(stageSceneOf(now));
        this.keepVisible = true;
      }
      this.sceneIdx = -1;
    }
    await this.seek(Math.min(this.t, compiled.duration));
    return true;
  }

  /** Playback volume of recorded lines (0..1). */
  setVoiceVolume(volume: number): void {
    this.audio.setVoiceVolume(volume);
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get duration(): number {
    return this.compiled.duration;
  }

  get state(): RenderState | null {
    return this.lastState;
  }

  subscribe(fn: PlayerListener): () => void {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  /**
   * Like `subscribe`, but meant for React state: while the clock runs it fires at most every SLOW_MS (together for all slow listeners,
   * so their state updates land in one commit); while paused it fires on every drawn frame, and once more when play / pause toggles.
   */
  subscribeSlow(fn: PlayerListener): () => void {
    this.slowListeners.add(fn);
    return () => void this.slowListeners.delete(fn);
  }

  private fireSlow(state: RenderState): void {
    this.lastSlow = performance.now();
    for (const fn of this.slowListeners) fn(state, this);
  }

  async play(): Promise<void> {
    if (this.t >= this.duration) await this.seek(0);
    this.playing = true;
    this.waiting = false;
    this.audioOn = true;
    this.voiceKey = '';
    if (this.lastState) this.fireSlow(this.lastState);
    await this.audio.resume().catch(() => undefined);
    if (this.lastState) void this.syncAudio(this.lastState);
  }

  /**
   * Switch to offline rendering and jump to `t`: from now on the clock moves only through `stepTo`, playing sequentially (scene changes
   * take the transition path of a play-through). Call again to start another stretch.
   */
  async startOffline(t: number, mouth: ((ev: VoiceEvent, t: number) => number | null) | null = null): Promise<void> {
    this.offline = { target: t, mouth };
    this.stage.dropSnapshot();
    this.audio.stopVoice();
    this.audioOn = false;
    this.auto = true;
    this.rate = 1;
    this.playing = true;
    this.waiting = false;
    this.freshStart = true;
    try {
      await this.seek(t);
    } finally {
      this.freshStart = false;
    }
    this.playing = true;
  }

  /** While an offline stretch is being entered: never rebuild the scene before it as a transition source. */
  private freshStart = false;

  /** The scene entry a ticker frame started (busy until it resolves). */
  private entering: Promise<unknown> | null = null;

  /** Resolves once no scene entry is running (offline rendering waits for it instead of dropping frames). */
  async whenIdle(): Promise<void> {
    while (this.busy && this.entering) {
      const p = this.entering;
      await p;
      if (this.entering === p) break; // busy for another reason (an awaited seek): nothing of ours to wait for
    }
  }

  /** Offline rendering: the next ticker frame moves the clock to `t` (project seconds). */
  stepTo(t: number): void {
    if (!this.offline) throw new Error('stepTo outside offline rendering');
    this.offline.target = t;
    this.dirty = true;
  }

  pause(): void {
    this.playing = false;
    this.audio.stopVoice();
    this.voiceKey = '';
    if (this.lastState) this.fireSlow(this.lastState);
    void this.audio.suspend().catch(() => undefined);
  }

  /** Jump anywhere: the frame is exactly evaluate(t) with models / motions / physics prepared first. */
  async seek(t: number): Promise<void> {
    this.seekEpoch++;
    this.revealedBeat = null;
    this.t = Math.min(this.duration, Math.max(0, t));
    this.waiting = false;
    if (this.busy) {
      this.pendingSeek = this.t;
      return;
    }
    this.busy = true;
    try {
      let target: number | null = this.t;
      while (target !== null) {
        this.pendingSeek = null;
        this.t = target;
        await this.show(false);
        target = this.pendingSeek;
      }
    } finally {
      this.busy = false;
    }
  }

  /** Click / space: finish the typewriter, or move on to the next line. */
  advance(): void {
    const s = this.lastState;
    if (!s) return;
    const beat = this.currentBeat();
    if (s.subtitle && s.subtitle.visibleChars < s.subtitle.totalChars && beat) {
      // a line whose voice is still playing: only the text is completed, the clock and the voice are not touched
      const v = this.voiceEventAt(this.t);
      if (v && v.ev.beatId === beat.id && this.t < v.ev.at + v.ev.seconds) {
        this.revealedBeat = beat.id;
        this.dirty = true;
        return;
      }
      void this.seek(beat.textEnd + 1e-3);
      return;
    }
    if (this.waiting && beat) {
      void this.seek(beat.end + 1e-3); // seek clears the hold
      return;
    }
    const next = this.compiled.scenes[s.sceneIndex]!.beats.find((b) => b.start > this.t + 1e-6);
    if (next) void this.seek(next.start);
  }

  private currentBeat(): CompiledBeat | null {
    const scene = this.compiled.scenes[this.sceneIdx];
    return scene?.beats.find((b) => this.t >= b.start && this.t < b.end) ?? null;
  }

  private tick(dt: number): void {
    if (this.busy) return;
    if (this.playing && !this.waiting) {
      const prev = this.t;
      let next = this.offline ? Math.max(prev, this.offline.target) : prev + dt * this.rate;
      if (!this.auto) {
        const b = this.currentBeat();
        if (b && b.kind !== 'pause' && b.text && next >= b.end) {
          next = b.end - 1e-3;
          this.waiting = true;
        }
      }
      if (next >= this.duration) {
        next = this.duration;
        this.playing = false;
      }
      if (!this.offline) for (const e of this.compiled.se) if (e.at > prev && e.at <= next) void this.playSe(e.assetId, e.volume);
      this.t = next;
      this.dirty = true;
    }
    if (!this.dirty) return;
    this.dirty = false;
    const state = evaluate(this.compiled, this.t);
    if (state.sceneIndex !== this.sceneIdx) {
      this.busy = true;
      this.entering = this.show(this.playing && state.sceneIndex === this.sceneIdx + 1)
        .catch((e) => console.error(e))
        .finally(() => (this.busy = false));
      return;
    }
    this.render(state);
    this.prefetch(state);
  }

  /** Enter the scene at `this.t` if needed and draw the frame. `snapshot`: freeze the old scene for a transition. */
  private async show(snapshot: boolean): Promise<void> {
    let state = evaluate(this.compiled, this.t);
    // Landing inside a scene's transition lead-in by a jump: the outgoing picture is rebuilt first so the transition has something to run over.
    // (An offline stretch starts like the first scene instead: the scene before it is not part of the output, so the transition comes from the colour.)
    if (!snapshot && !this.freshStart && state.transition && state.sceneIndex > 0 && !this.stage.transitionActive) await this.rebuildOutgoing(state.sceneIndex);
    const changed = state.sceneIndex !== this.sceneIdx;
    if (changed) {
      const scene = this.compiled.scenes[state.sceneIndex]!;
      if (snapshot && scene.transitionIn.kind !== 'cut' && this.sceneIdx >= 0) this.stage.captureSnapshot();
      // A jump (editor click, seek bar) loads the new scene's background, models, motions and expressions while the previous
      // frame stays on screen; only the final swap, which needs no I/O, happens with the stage hidden. Never seconds of black.
      if (!snapshot && this.sceneIdx >= 0) await this.stage.prepare(stageSceneOf(scene));
      if (!this.keepVisible) this.stage.setSceneVisible(false);
      this.keepVisible = false;
      await this.stage.setScene(stageSceneOf(scene));
      this.sceneIdx = state.sceneIndex;
      // The next scene's pictures are fetched and decoded now, long before the 5 s model prefetch, so entering it never waits for an image.
      const following = this.compiled.scenes[state.sceneIndex + 1];
      if (following) void this.stage.preloadBackgrounds([...new Set(following.bgSegments.map((g) => g.assetId))]).catch((e) => console.warn('background preload failed', e));
    }
    state = evaluate(this.compiled, this.t);
    const settle = changed || !this.playing;
    this.stage.resync(settle ? SETTLE_SECONDS : 0);
    this.render(state);
    if (settle) {
      await this.stage.whenSettled();
      this.stage.settle(SETTLE_SECONDS);
      this.stage.setSceneVisible(true);
    }
    this.prefetch(state);
  }

  /** Show scene `i-1` just before scene `i` starts and freeze it (the transition snapshot of a sequential play-through). */
  private async rebuildOutgoing(i: number): Promise<void> {
    const prev = this.compiled.scenes[i - 1]!;
    const at = Math.max(prev.start, this.compiled.scenes[i]!.start - 1e-3);
    if (this.sceneIdx !== i - 1) {
      this.stage.setSceneVisible(false);
      await this.stage.setScene(stageSceneOf(prev));
      this.sceneIdx = i - 1;
    }
    const old = evaluate(this.compiled, at);
    this.stage.resync(SETTLE_SECONDS);
    this.render(old);
    await this.stage.whenSettled();
    this.stage.settle(SETTLE_SECONDS);
    this.stage.setSceneVisible(true);
    this.stage.captureSnapshot();
  }

  // ---- editor support: geometry for the direct-manipulation handles, frame grabs for thumbnails -----------
  /** Head / body boxes of the visible people in stage pixels. */
  geometry() {
    return this.stage.actorGeometry();
  }
  stageToWorld(p: Pt): Pt | null {
    return this.stage.stageToWorld(p);
  }
  stageBgGetter() {
    return this.stage.sceneInfo?.bg ?? null;
  }
  calibration(modelId: string): Calibration | null {
    try {
      return this.library.calibrationSync(modelId);
    } catch {
      return null;
    }
  }
  /** Seek to `t`, then copy the finished frame into a `w` x `h` canvas. */
  async grab(t: number, w: number, h: number): Promise<HTMLCanvasElement> {
    await this.seek(t);
    this.stage.app.render();
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')!.drawImage(this.stage.app.canvas as HTMLCanvasElement, 0, 0, w, h);
    return canvas;
  }

  private render(shown: RenderState): void {
    let state = shown;
    if (state.subtitle?.beatId !== this.revealedBeat) this.revealedBeat = null;
    else if (state.subtitle && state.subtitle.visibleChars < state.subtitle.totalChars) state = { ...state, subtitle: { ...state.subtitle, visibleChars: state.subtitle.totalChars } };
    if (this.audioOn) this.syncVoice();
    this.lipSync(state);
    this.stage.apply(state);
    this.lastState = state;
    if (this.audioOn) void this.syncAudio(state);
    for (const fn of this.listeners) fn(state, this);
    if (this.slowListeners.size > 0 && (!this.playing || performance.now() - this.lastSlow >= SLOW_MS)) this.fireSlow(state);
  }

  private prefetch(state: RenderState): void {
    const next = state.sceneIndex + 1;
    const scene = this.compiled.scenes[state.sceneIndex]!;
    if (next >= this.compiled.scenes.length || this.prefetched.has(next) || scene.end - this.t > PREFETCH_SECONDS) return;
    this.prefetched.add(next);
    this.stage.prepare(stageSceneOf(this.compiled.scenes[next]!)).catch((e) => {
      this.prefetched.delete(next);
      console.error(e);
    });
  }

  /** The voiced line whose beat is on screen at `this.t` (its recording may be shorter than the beat), or null. */
  private voiceEventAt(t: number): { ev: VoiceEvent; end: number } | null {
    const events = this.compiled.voice;
    if (!events) return null;
    let ev: VoiceEvent | undefined;
    for (const e of events) if (e.at <= t + 1e-9) ev = e;
    if (!ev) return null;
    for (const sc of this.compiled.scenes) {
      const b = sc.beats.find((x) => x.id === ev!.beatId);
      if (b) return t < b.end ? { ev, end: b.end } : null;
    }
    return null;
  }

  /** Starts the voice of the beat that is on screen (from the right offset), stops it when the beat is left; prefetches the next lines. */
  private syncVoice(): void {
    if (!this.compiled.voice) return;
    if (!this.playing) {
      this.audio.stopVoice();
      return;
    }
    if (this.rate !== this.voiceRate) {
      this.voiceRate = this.rate;
      this.audio.setVoiceRate(this.rate);
    }
    const seekedSince = this.seekEpoch !== this.voiceEpochSeen;
    this.voiceEpochSeen = this.seekEpoch;
    for (const e of this.compiled.voice) if (e.at > this.t && e.at - this.t < 8) void this.audio.loadVoice(e.url).catch(() => undefined);
    const cur = this.voiceEventAt(this.t);
    const active = cur && this.t < cur.ev.at + cur.ev.seconds ? cur.ev : null;
    if (!active) {
      if (this.audio.voicePlaying) this.audio.stopVoice();
      this.voiceKey = '';
      return;
    }
    const key = `${active.beatId}|${active.url}|${this.seekEpoch}`;
    if (key === this.voiceKey) return;
    this.voiceKey = key; // set first: a failing file is tried once, not on every frame
    // A line the clock just reached (or a jump to its very start) plays from its first sample, even when decoding takes a few hundred
    // milliseconds; only a real jump into the middle of a line, or a resume there, starts at the offset the clock has by then.
    const reached = this.t - active.at;
    const fromStart = reached < 0.05 || (!seekedSince && reached < 0.5);
    this.audio.stopVoice();
    void this.audio
      .loadVoice(active.url)
      .then((buf) => {
        if (this.voiceKey !== key || !this.playing) return; // superseded while decoding
        this.audio.startVoice(buf, fromStart ? 0 : Math.max(0, this.t - active.at), this.rate);
      })
      .catch((e) => console.warn(`voice ${active.url} failed`, e));
  }

  /** While a recorded line plays, the speaker's mouth follows the audio; the text-based mouth only drives beats without a recording. */
  private lipSync(state: RenderState): void {
    if (this.offline) {
      const cur = this.offline.mouth && this.voiceEventAt(this.t);
      if (!cur) return;
      const level = this.offline.mouth!(cur.ev, this.t);
      const a = state.actors.find((x) => x.castId === cur.ev.speakerId);
      if (a && level !== null) a.mouth = Math.min(1, level * state.ui.performance.mouthGain);
      return;
    }
    if (!this.audioOn || !this.playing || !this.compiled.voice) return;
    const cur = this.voiceEventAt(this.t);
    if (!cur) return;
    const a = state.actors.find((x) => x.castId === cur.ev.speakerId);
    if (!a) return;
    const gain = state.ui.performance.mouthGain;
    a.mouth = Math.min(1, (this.audio.voiceMouth() ?? 0) * gain);
  }

  private async audioUrl(assetId: string): Promise<string | null> {
    return (await this.library.catalog()).audio.find((a) => a.id === assetId)?.url ?? null;
  }

  private async syncAudio(state: RenderState): Promise<void> {
    const want = state.audio.bgm;
    const key = want ? `${want.assetId}@${want.volume}` : '';
    if (key === this.bgmKey) return;
    this.bgmKey = key;
    try {
      const url = want ? await this.audioUrl(want.assetId) : null;
      if (want && !url) console.warn(`BGM asset "${want.assetId}" is not in the audio library`);
      await this.audio.setBgm(want?.assetId ?? null, url, want?.volume ?? 0);
    } catch (e) {
      console.warn('bgm failed', e);
    }
  }

  private async playSe(assetId: string, volume: number): Promise<void> {
    const url = await this.audioUrl(assetId);
    if (url) await this.audio.playSe(url, volume).catch((e) => console.warn('se failed', e));
  }

  dispose(): void {
    this.stage.app.ticker.remove(this.tickFn);
    this.listeners.clear();
  }
}
