import type { Ticker } from 'pixi.js';
import type { CubismInternalModel, Live2DModel } from 'untitled-pixi-live2d-engine/cubism';
import type { AxisSigns } from '@shared/schema/calibration';
import { ParamOverride, type ParamAccess } from './ParamOverride';
import { idleNameOf } from '@shared/timeline/motionMap';
import { STAGE_PARAM_IDS, legacyParamId, legacyParamRange } from '@shared/catalog/cubism2';
import { ensureLegacyRuntime, type EngineRuntime } from './runtime';
import { installFastGlState } from './fastGlState';

type Runtime = EngineRuntime;

/** The Cubism 2 core model calls we use (Live2DModelWebGL). */
interface LegacyCore {
  getParamIndex(id: string): number;
  getParamFloat(i: number): number;
  setParamFloat(i: number, v: number): unknown;
}
/** The Cubism 2 internal model calls we use. */
interface LegacyInternal {
  drawDataCount: number;
  getDrawableVertices(i: number): Float32Array;
  coreModel: { update(): void; drawParamWebGL: { gl?: unknown } };
  updateWebGLContext(gl: WebGLRenderingContext, glContextID: number): void;
}

/**
 * The Cubism 2 core prepares its shaders inside `update()`, so a model must have a GL context before anything updates it ahead of
 * its first frame (the calibration probe, the stage's settle). It gets this small off-screen one; the engine switches the model to the stage's context
 * on its first draw (`renderLive2D` sees a different gl).
 */
let probeGl: WebGLRenderingContext | null = null;
function legacyProbeContext(im: LegacyInternal): void {
  if (im.coreModel.drawParamWebGL.gl) return;
  probeGl ??= document.createElement('canvas').getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: false });
  if (!probeGl) throw new Error('无法创建 WebGL 上下文（Cubism 2 模型校准需要）');
  im.updateWebGLContext(probeGl, -1);
}

/** Parameter table + access of one model, for either runtime. */
interface CoreAccess {
  params: ParamInfo[];
  get(i: number): number;
  set(i: number, v: number): void;
}

/** Cubism 3+: every parameter of the model, read from the Core. */
function modernAccess(core: CubismInternalModel['coreModel']): CoreAccess {
  const ids = (core as unknown as CoreInternals)._model.parameters.ids;
  return {
    params: ids.map((pid, index) => ({
      id: pid,
      index,
      min: core.getParameterMinimumValue(index),
      max: core.getParameterMaximumValue(index),
      default: core.getParameterDefaultValue(index),
    })),
    get: (i) => core.getParameterValueByIndex(i),
    set: (i, v) => core.setParameterValueByIndex(i, v),
  };
}

/**
 * Cubism 2: the Core neither lists parameters nor reports their ranges, so a legacy actor exposes the parameters the stage drives,
 * under their Cubism 3 ids (`ParamAngleX`), mapped to the Cubism 2 ones (`PARAM_ANGLE_X`) with the standard ranges.
 */
function legacyAccess(core: LegacyCore): CoreAccess {
  const native: number[] = [];
  const params: ParamInfo[] = [];
  for (const id of STAGE_PARAM_IDS) {
    const lid = legacyParamId(id);
    const n = core.getParamIndex(lid);
    if (n < 0) continue;
    const r = legacyParamRange(lid);
    native.push(n);
    params.push({ id, index: params.length, min: r.min, max: r.max, default: r.default });
  }
  return { params, get: (i) => core.getParamFloat(native[i]!), set: (i, v) => void core.setParamFloat(native[i]!, v) };
}

export interface ParamInfo {
  id: string;
  index: number;
  min: number;
  max: number;
  default: number;
}

/** The slice of the Cubism core model we touch that the public typings do not expose. */
interface CoreInternals {
  _model: { parameters: { ids: string[]; values?: { buffer: ArrayBufferLike } }; drawables?: { vertexPositions?: Array<{ buffer: ArrayBufferLike } | undefined> } };
}

/** Creation counter: tells which actor was created last (see shared/cubismHeap). */
let creationSeq = 0;

const BREATH_DEPTH = 0.05;
export const NEUTRAL_SIGNS: AxisSigns = { headSign: 1, bodySign: 1, eyeSign: 1 };

export interface ActorOptions {
  /** Stable id used by debug hooks. */
  id: string;
  modelUrl: string;
  /** Cubism 2 model (`ModelEntry.legacy`): loaded with the legacy runtime. */
  legacy?: boolean;
  signs?: AxisSigns;
  ticker?: Ticker;
}

export class Live2DActor {
  readonly id: string;
  /** Creation order among all actors of this page. */
  readonly seq = ++creationSeq;
  /** Motion / expression names fetched ahead of time (carried over when the actor is rebuilt after a heap re-allocation). */
  readonly preloadedMotions = new Set<string>();
  readonly preloadedExpressions = new Set<string>();
  /** The Pixi container to place on a stage. Never flip it (scale.x must stay > 0). */
  readonly model: Live2DModel;
  readonly internal: CubismInternalModel;
  readonly override: ParamOverride;
  readonly params: ParamInfo[];
  /** Cubism 2 model (Girls Band Party). */
  readonly legacy: boolean;
  private readonly access: CoreAccess;
  private readonly indexById = new Map<string, number>();
  /** Parameter values captured right before the core model update: motion + expression + override + physics. */
  private readonly applied: Float64Array;
  private idleName: string | null = null;
  private mouth = 0;
  private readonly mouthIndex: number;
  private motionToken = 0;
  /** `playMotion` calls that are still loading: while any is pending the queue is allowed to be empty. */
  private inflight = 0;
  private aliveAfter = 0;
  private lastNow = 0;

  private constructor(
    private readonly rt: Runtime,
    id: string,
    model: Live2DModel,
    signs: AxisSigns,
  ) {
    this.id = id;
    this.model = model;
    this.internal = model.internalModel as CubismInternalModel;
    const core = this.internal.coreModel;
    this.legacy = typeof (core as unknown as Partial<LegacyCore>).getParamFloat === 'function';
    this.access = this.legacy ? legacyAccess(core as unknown as LegacyCore) : modernAccess(core);
    if (this.legacy) legacyProbeContext(this.internal as unknown as LegacyInternal);
    this.params = this.access.params;
    this.params.forEach((p) => this.indexById.set(p.id, p.index));
    this.mouthIndex = this.indexById.get('ParamMouthOpenY') ?? -1;
    this.applied = new Float64Array(this.params.length);

    const access: ParamAccess = {
      indexOf: (pid) => this.indexById.get(pid) ?? -1,
      get: (i) => this.access.get(i),
      set: (i, v) => this.access.set(i, v),
      min: (i) => this.params[i]!.min,
      max: (i) => this.params[i]!.max,
    };
    this.override = new ParamOverride(access, signs);
    this.hook();
    // the GL-state shortcut is written against the Cubism 3+ renderer; Cubism 2 models keep the engine's own save / restore
    if (!this.legacy) installFastGlState(this.internal);
  }

  static async load(modernRt: Runtime, opts: ActorOptions): Promise<Live2DActor> {
    const rt = opts.legacy ? await ensureLegacyRuntime() : modernRt;
    const model = await rt.Live2DModel.from(opts.modelUrl, {
      autoFocus: false,
      autoHitTest: false,
      // The SDK sample breath sways the head by +-7.5 degrees on ParamAngleX, which would fight the facing
      // overlay; keep ParamBreath (chest) and only a hint of head sway.
      breathDepth: BREATH_DEPTH,
      ...(opts.ticker ? { ticker: opts.ticker } : {}),
    });
    return new Live2DActor(rt, opts.id, model, opts.signs ?? NEUTRAL_SIGNS);
  }

  /**
   * Replace the engine's focus step (runs after saveParameters + expressions, before breath and
   * physics) with our overlay, and snapshot the final values just before the core update.
   */
  private hook(): void {
    const im = this.internal;
    const update = im.update.bind(im);
    im.update = (dt, now) => {
      this.lastNow = now;
      this.override.step(dt / 1000);
      update(dt, now);
      this.keepAlive(now);
    };
    im.updateFocus = () => {
      this.override.apply();
      this.applyMouth();
    };
    im.on('beforeModelUpdate', () => {
      for (let i = 0; i < this.applied.length; i++) this.applied[i] = this.access.get(i);
    });
  }

  /**
   * Nobody on stage is ever frozen: when the motion queue has run dry (a one-shot finished before the timeline's next event,
   * a start was refused, a model without a compiled idle) the actor's idle loop starts again on the next frame. Only for a
   * model that is on stage and not in the middle of starting something.
   */
  private keepAlive(now: number): void {
    if (!this.model.parent || this.inflight > 0 || now < this.aliveAfter || !this.internal.motionManager.isFinished()) return;
    this.aliveAfter = now + 250; // a model whose idle cannot start is retried a few times a second, not every frame
    const idle = this.idleName ?? idleNameOf(this.motionNames);
    if (idle) void this.playMotion(idle, { loop: true });
  }

  /** Pseudo lip-sync: mouth opening (0..1 of the parameter range) held until changed; 0 leaves the motion alone. */
  setMouth(v: number): void {
    this.mouth = Math.min(1, Math.max(0, v));
  }

  private applyMouth(): void {
    if (this.mouth <= 0 || this.mouthIndex < 0) return;
    const p = this.params[this.mouthIndex]!;
    this.access.set(this.mouthIndex, Math.max(this.access.get(this.mouthIndex), p.min + (p.max - p.min) * this.mouth));
  }

  /**
   * Run `seconds` of model time in small steps (physics settles after a seek / swap). `model.update` only advances the clock, so
   * every step also runs the internal update (motions, physics, pose): otherwise the whole span would be applied as one big step
   * on the next rendered frame and the hair / clothes would jump.
   */
  settle(seconds: number, stepMs = 33): void {
    if (this.legacy) {
      this.dropPendingTime(); // see updateHidden: a Cubism 2 model is only ever advanced inside its draw
      return;
    }
    for (let t = 0; t < seconds * 1000; t += stepMs) {
      this.model.update(stepMs);
      this.updateHidden();
    }
  }

  /**
   * The engine only advances a model while it is rendered (`model.update` just accumulates time). A hidden actor keeps
   * living through this, so physics and motions never jump by a whole backlog on the first visible frame.
   */
  updateHidden(): void {
    const dt = this.model.deltaTime;
    if (dt === 0) return;
    if (this.legacy) {
      // A Cubism 2 core update also prepares the clipping masks on the GPU. Run outside a draw it leaves the stage's GL context in a
      // state that Pixi cannot repair (`renderer.resetState()` does not help): from then on every filtered actor, Cubism 5 included,
      // draws nothing. A hidden Cubism 2 actor therefore stands still and drops the time instead of catching up later in one step.
      this.model.deltaTime = 0;
      return;
    }
    this.model.deltaTime = 0;
    this.internal.update(dt, this.model.elapsedTime);
  }

  /**
   * Upload the model's textures to the GPU now. The engine does it lazily on the first frame the model is drawn, which for a person who
   * walks in, fades in or changes costume mid-shot means three 2048 x 2048 uploads inside one frame (a 30 - 50 ms stall).
   * `limit` caps the textures uploaded by this call (one per frame spreads a costume over a few frames); returns how many are still missing.
   */
  preupload(renderer: { gl: WebGL2RenderingContext; uid: number; texture: { bind(t: unknown, unit: number): void; resetState(): void } }, limit = Infinity): number {
    const m = this.model as unknown as { textures: Array<{ source: { _gpuData: Record<number, unknown> } }> };
    const flip = (this.internal as unknown as { textureFlipY: boolean }).textureFlipY;
    let touched = false;
    let left = 0;
    for (const tex of m.textures) {
      if (tex.source._gpuData[renderer.uid]) continue;
      if (limit <= 0) {
        left++;
        continue;
      }
      limit--;
      renderer.gl.pixelStorei(renderer.gl.UNPACK_FLIP_Y_WEBGL, flip);
      renderer.texture.bind(tex, 0);
      touched = true;
    }
    if (touched) {
      renderer.gl.pixelStorei(renderer.gl.UNPACK_FLIP_Y_WEBGL, false); // Pixi's default: later uploads (backgrounds) must not flip
      renderer.texture.resetState();
    }
    return left;
  }

  /** Forget model time accumulated while the actor was not on stage (it must not be applied in one step later). */
  dropPendingTime(): void {
    this.model.deltaTime = 0;
  }

  /** Final value the renderer used last frame (includes the overlay). */
  appliedValue(id: string): number | null {
    const i = this.indexById.get(id);
    return i === undefined ? null : this.applied[i]!;
  }

  /** Motion + saved-state value (what the parameter returns to once the overlay is zero). */
  baseValue(id: string): number | null {
    const i = this.indexById.get(id);
    return i === undefined ? null : this.access.get(i);
  }

  hasParam(id: string): boolean {
    return this.indexById.has(id);
  }

  /** Motion keys exactly as in model3.json. */
  get motionNames(): string[] {
    return Object.keys(this.internal.motionManager.definitions);
  }

  /** True while the motion queue still has a running motion (a finished queue means the model is only breathing / blinking). */
  get motionRunning(): boolean {
    return !this.internal.motionManager.isFinished();
  }

  get expressionNames(): string[] {
    // Cubism 3+ definitions say `Name`, Cubism 2 ones `name`
    return (this.internal.motionManager.expressionManager?.definitions ?? []).map((d) => (d as { Name?: string; name?: string }).Name ?? (d as { name?: string }).name ?? '');
  }

  /** The motion that returns after a one-shot motion finishes (looped). */
  setIdle(name: string | null): void {
    this.idleName = name;
  }

  /**
   * Play a motion; a new call force-interrupts and cross-fades from the previous one.
   * One-shots fall back to the idle motion when they finish.
   */
  async playMotion(name: string, opts: { loop?: boolean; returnToIdle?: boolean; offset?: number; restart?: boolean } = {}): Promise<boolean> {
    const token = ++this.motionToken;
    const loop = opts.loop ?? false;
    const back = opts.returnToIdle ?? true;
    this.inflight++;
    try {
      // Start part-way through (seek): the engine begins a motion at (now - offsetTime). The motion object is cached
      // and shared, so the offset is always written, 0 included.
      const mm = this.internal.motionManager;
      const motion = await mm.loadMotion(name, 0);
      if (token !== this.motionToken) return false;
      // Cubism 2 motions cannot start part-way (no offset): a seek into a GBP motion starts it from the beginning
      if (motion && typeof motion.setOffsetTime === 'function') {
        const offset = Math.max(0, opts.offset ?? 0);
        const cycle = loop ? motion.getLoopDuration() : motion.getDuration();
        motion.setOffsetTime(cycle > 0 ? (loop ? offset % cycle : Math.min(offset, cycle)) : 0);
      }
      // The engine refuses to "start" the motion that is already current, which would leave a seek at the old position.
      if (opts.restart && (mm.state.currentGroup === name || mm.state.reservedGroup === name)) mm.stopAllMotions();
      return await this.model.motion(name, 0, this.rt.MotionPriority.FORCE, {
        loop,
        onFinish: () => {
          if (token === this.motionToken && !loop && back && this.idleName && this.idleName !== name) {
            void this.playMotion(this.idleName, { loop: true });
          }
        },
      });
    } finally {
      this.inflight--;
    }
  }

  /** Play `name` as the looping idle (and remember it for fallbacks). */
  async playIdle(name: string): Promise<boolean> {
    this.idleName = name;
    return this.playMotion(name, { loop: true });
  }

  /** Fetch + parse motion files ahead of time so the first play has no delay. */
  async preloadMotions(names: readonly string[]): Promise<void> {
    names.forEach((n) => this.preloadedMotions.add(n));
    await Promise.all(names.map((n) => this.internal.motionManager.loadMotion(n, 0)));
  }

  /** Fetch + parse expression files ahead of time (a scene change must not wait for a file while the stage is hidden). */
  async preloadExpressions(names: readonly string[]): Promise<void> {
    names.forEach((n) => this.preloadedExpressions.add(n));
    const em = this.internal.motionManager.expressionManager as unknown as { getExpressionIndex(n: string): number; loadExpression(i: number): Promise<unknown> } | undefined;
    if (!em) return;
    await Promise.all(
      names.map(async (n) => {
        const i = em.getExpressionIndex(n);
        if (i >= 0) await em.loadExpression(i).catch(() => undefined);
      }),
    );
  }

  /**
   * The Core heap view this model was created on. Models created before a heap re-allocation keep the old one and render frozen;
   * identity is compared by the library (staleModelIds).
   */
  heapToken(): ArrayBufferLike | null {
    if (this.legacy) return null; // the Cubism 2 runtime has its own memory: never stale
    const m = (this.internal.coreModel as unknown as CoreInternals)._model;
    return m.drawables?.vertexPositions?.[0]?.buffer ?? m.parameters.values?.buffer ?? null;
  }

  /** Read one driven parameter (index into `params`), for either runtime. */
  paramValue(i: number): number {
    return this.access.get(i);
  }

  /** Write one driven parameter (index into `params`), for either runtime. */
  setParamValue(i: number, v: number): void {
    this.access.set(i, v);
  }

  /**
   * Run the core update now and read every drawable's vertices (model-local pixels) with its visibility: for the calibration probe.
   * Cubism 2 exposes no per-drawable visibility, so every drawable with vertices counts as visible there.
   */
  probePose(): { pose: Float32Array[]; visible: boolean[] } {
    const pose: Float32Array[] = [];
    const visible: boolean[] = [];
    if (this.legacy) {
      const im = this.internal as unknown as LegacyInternal;
      im.coreModel.update();
      for (let i = 0; i < im.drawDataCount; i++) {
        const v = im.getDrawableVertices(i);
        pose.push(v);
        visible.push(v.length > 0);
      }
      return { pose, visible };
    }
    const im = this.internal;
    const core = im.coreModel;
    core.update();
    const n = core.getDrawableCount();
    for (let i = 0; i < n; i++) {
      pose.push(im.getDrawableVertices(i));
      visible.push(core.getDrawableDynamicFlagIsVisible(i) && core.getDrawableOpacity(i) > 0.02 && pose[i]!.length > 0);
    }
    return { pose, visible };
  }

  /** Sampled sum of the Core's output vertices: changes whenever the model's rendered shape changes (debug / tests). */
  vertexHash(): number {
    let h = 0;
    if (this.legacy) {
      const im = this.internal as unknown as LegacyInternal;
      for (let d = 0; d < im.drawDataCount; d += 3) {
        const v = im.getDrawableVertices(d);
        for (let i = 0; i < v.length; i += 7) h += v[i]!;
      }
      return h;
    }
    const core = this.internal.coreModel;
    const n = core.getDrawableCount();
    for (let d = 0; d < n; d += 3) {
      const v = core.getDrawableVertices(d);
      for (let i = 0; i < v.length; i += 7) h += v[i]!;
    }
    return h;
  }

  stopMotions(): void {
    this.motionToken++;
    this.internal.motionManager.stopAllMotions();
  }

  async setExpression(name: string | null): Promise<boolean> {
    if (name === null) {
      this.internal.motionManager.expressionManager?.resetExpression();
      return true;
    }
    return this.model.expression(name);
  }

  get lastFrameTime(): number {
    return this.lastNow;
  }

  destroy(): void {
    this.motionToken++;
    this.model.parent?.removeChild(this.model);
    this.model.destroy({ children: true, texture: true });
  }
}
