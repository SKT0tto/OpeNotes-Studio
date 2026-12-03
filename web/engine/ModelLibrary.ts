/**
 * Loaded-model cache for the stage: catalog + calibration access, shared Live2D actor instances (LRU, max 10),
 * and background textures. One actor instance exists per model id.
 */
import { Assets, type Texture, type Ticker } from 'pixi.js';
import type { Calibration } from '@shared/schema/calibration';
import type { BackgroundEntry, CompactCatalog, ModelEntry } from '@shared/schema/assets';
import type { CompileContext } from '@shared/timeline/types';
import type { GroundOverride } from '@shared/schema/ground';
import { fetchBackgroundGround, fetchCalibration, fetchCatalog, fetchModel, saveCalibration } from '../api';
import { staleModelIds } from '@shared/cubismHeap';
import { Live2DActor, NEUTRAL_SIGNS } from './Live2DActor';
import { registerDebugActor } from './debugHooks';
import { probeModel } from './ModelProbe';
import { placeholderCalibration } from './missingCalibration';
import { ensureRuntime } from './runtime';

export const MAX_CACHED_MODELS = 10;

type Runtime = Awaited<ReturnType<typeof ensureRuntime>>;

export class ModelLibrary {
  private catalogP: Promise<CompactCatalog> | null = null;
  private readonly entries = new Map<string, Promise<ModelEntry>>();
  private readonly cals = new Map<string, Calibration>();
  private readonly actors = new Map<string, Promise<Live2DActor>>();
  private readonly ready = new Map<string, Live2DActor>();
  private readonly unregister = new Map<string, () => void>();
  private readonly reloadListeners = new Set<(fresh: Live2DActor, old: Live2DActor | null) => void>();
  private readonly textures = new Map<string, Promise<Texture>>();
  private readonly bgUrls = new Map<string, string>();
  private readonly grounds = new Map<string, Promise<GroundOverride | null>>();
  /** Cubism 2 models that could not be loaded (no live2d.min.js): model id -> reason. The stage shows a stand-in for them. */
  private readonly missing = new Map<string, string>();
  private readonly missingNames = new Map<string, string>();
  private readonly missingListeners = new Set<() => void>();
  /** Model ids used by the scene on screen; never evicted. */
  private pinned = new Set<string>();

  constructor(
    private readonly rt: Runtime,
    private readonly ticker: Ticker,
  ) {}

  static async create(coreUrl: string, ticker: Ticker, memoryMB?: number): Promise<ModelLibrary> {
    return new ModelLibrary(await ensureRuntime(coreUrl, memoryMB), ticker);
  }

  catalog(): Promise<CompactCatalog> {
    return (this.catalogP ??= fetchCatalog());
  }

  async background(id: string): Promise<BackgroundEntry> {
    let b = (await this.catalog()).backgrounds.find((x) => x.id === id);
    if (!b) {
      // maybe just uploaded: refetch once
      this.catalogP = fetchCatalog();
      b = (await this.catalogP).backgrounds.find((x) => x.id === id);
    }
    if (!b) throw new Error(`unknown background "${id}"`);
    return b;
  }

  model(id: string): Promise<ModelEntry> {
    let p = this.entries.get(id);
    if (!p) this.entries.set(id, (p = fetchModel(id)));
    return p;
  }

  async backgroundTexture(id: string): Promise<Texture> {
    let p = this.textures.get(id);
    if (!p) {
      const entry = await this.background(id);
      p = this.textures.get(id);
      if (!p) {
        this.bgUrls.set(id, entry.url);
        this.textures.set(id, (p = Assets.load<Texture>({ src: entry.url, parser: 'loadTextures' })));
      }
    }
    return p;
  }

  /** Ids of the backgrounds whose texture is loaded (or loading). */
  loadedBackgrounds(): string[] {
    return [...this.textures.keys()];
  }

  /**
   * Forget a background's texture so the next `backgroundTexture(id)` loads it again; the caller destroys the GPU copy with
   * `unloadBackground(url)` once nothing draws it any more.
   */
  forgetBackground(id: string): string | null {
    const url = this.bgUrls.get(id) ?? null;
    this.textures.delete(id);
    this.bgUrls.delete(id);
    return url;
  }

  unloadBackground(url: string): void {
    void Assets.unload(url).catch(() => undefined);
  }

  ground(id: string): Promise<GroundOverride | null> {
    let p = this.grounds.get(id);
    if (!p) this.grounds.set(id, (p = fetchBackgroundGround(id)));
    return p;
  }

  /** Forget a cached ground override (after the lab saved a new one). */
  invalidateGround(id: string): void {
    this.grounds.delete(id);
  }

  calibrationSync(modelId: string): Calibration {
    const c = this.cals.get(modelId);
    if (!c) throw new Error(`model "${modelId}" is not calibrated yet`);
    return c;
  }

  /** Saved calibration, or probe the model once and persist the result. */
  async calibration(modelId: string): Promise<Calibration> {
    const have = this.cals.get(modelId);
    if (have) return have;
    let cal = await fetchCalibration(modelId);
    if (!cal) {
      const probing = await this.tryAcquire(modelId);
      if (!probing) {
        // not loadable here (Cubism 2 without its runtime): placed as a stand-in, nothing saved
        const stand = placeholderCalibration(modelId);
        this.cals.set(modelId, stand);
        return stand;
      }
      probing.model.update(16);
      probing.model.update(16);
      cal = await saveCalibration(probeModel(probing, modelId));
    }
    this.cals.set(modelId, cal);
    const actor = this.ready.get(modelId);
    if (actor) actor.override.signs = cal;
    return cal;
  }

  /** Why a model cannot be loaded on this machine (it is drawn as a stand-in), or null. */
  unavailable(modelId: string): string | null {
    return this.missing.get(modelId) ?? null;
  }

  /** Character name for a stand-in's label. */
  nameOf(modelId: string): string {
    return this.missingNames.get(modelId) ?? modelId;
  }

  /** Every model that is drawn as a stand-in, with the reason. */
  unavailableModels(): Array<{ id: string; reason: string }> {
    return [...this.missing].map(([id, reason]) => ({ id, reason }));
  }

  /** Called whenever a model joins the unavailable list. */
  onUnavailable(fn: () => void): () => void {
    this.missingListeners.add(fn);
    return () => this.missingListeners.delete(fn);
  }

  /**
   * `acquire`, except that a Cubism 2 model which fails to load (no live2d.min.js on this machine) gives null and is remembered as
   * unavailable instead of failing the whole scene. A Cubism 3+ model failing is still an error.
   */
  async tryAcquire(modelId: string): Promise<Live2DActor | null> {
    if (this.missing.has(modelId)) return null;
    try {
      return await this.acquire(modelId);
    } catch (e) {
      const entry = await this.model(modelId).catch(() => null);
      if (entry?.legacy !== true) throw e;
      const cat = await this.catalog().catch(() => null);
      this.missingNames.set(modelId, cat?.characters.find((c) => c.key === entry.characterKey)?.name ?? entry.characterKey);
      this.missing.set(modelId, e instanceof Error ? e.message : String(e));
      console.warn(`[stage] ${modelId}: shown as a stand-in`, e);
      for (const fn of this.missingListeners) fn();
      return null;
    }
  }

  /** The shared actor for a model id (loads on first use). */
  acquire(modelId: string): Promise<Live2DActor> {
    let p = this.actors.get(modelId);
    if (!p) {
      p = (async () => {
        const actor = await this.loadFresh(modelId);
        this.ready.set(modelId, actor);
        this.unregister.set(modelId, registerDebugActor(actor));
        await this.repairHeap();
        this.evict();
        return this.ready.get(modelId) ?? actor;
      })();
      this.actors.set(modelId, p);
      p.catch(() => this.actors.delete(modelId));
    }
    return p;
  }

  private async loadFresh(modelId: string): Promise<Live2DActor> {
    const [entry, saved] = await Promise.all([this.model(modelId), fetchCalibration(modelId)]);
    if (saved) this.cals.set(modelId, saved);
    return Live2DActor.load(this.rt, { id: modelId, modelUrl: entry.url, legacy: entry.legacy === true, signs: saved ?? NEUTRAL_SIGNS, ticker: this.ticker });
  }

  /**
   * Safety net for the Cubism Core heap (see shared/cubismHeap): when loading a model made the Core re-allocate its heap, every
   * model created before it renders frozen. Rebuild those; the stage swaps the new instance in on its next frame.
   */
  private async repairHeap(): Promise<void> {
    for (let round = 0; round < 4; round++) {
      const stale = staleModelIds([...this.ready.values()].map((a) => ({ id: a.id, seq: a.seq, token: a.heapToken() })));
      if (stale.length === 0) return;
      console.error(`[cubism] heap reallocated, reloading ${stale.length} models`);
      await Promise.all(stale.map((id) => this.reload(id)));
    }
  }

  /** Called with (new, old) whenever a model's actor was rebuilt; the old one is destroyed right after. */
  onReload(fn: (fresh: Live2DActor, old: Live2DActor | null) => void): () => void {
    this.reloadListeners.add(fn);
    return () => void this.reloadListeners.delete(fn);
  }

  /** Destroy and re-create one model's actor (new heap view); callers holding the old instance must switch to `loaded(id)`. */
  async reload(modelId: string): Promise<Live2DActor> {
    const old = this.ready.get(modelId);
    const fresh = await this.loadFresh(modelId);
    await Promise.all([fresh.preloadMotions([...(old?.preloadedMotions ?? [])]), fresh.preloadExpressions([...(old?.preloadedExpressions ?? [])])]);
    const cal = this.cals.get(modelId);
    if (cal) fresh.override.signs = cal;
    this.unregister.get(modelId)?.();
    this.ready.set(modelId, fresh);
    this.actors.set(modelId, Promise.resolve(fresh));
    this.unregister.set(modelId, registerDebugActor(fresh));
    // Listeners (the stage) put the new instance where the old one stands; only then is the old one destroyed.
    for (const fn of this.reloadListeners) fn(fresh, old ?? null);
    old?.destroy();
    return fresh;
  }

  /** Loaded instance, or null while it is still loading. */
  loaded(modelId: string): Live2DActor | null {
    return this.ready.get(modelId) ?? null;
  }

  pin(modelIds: Iterable<string>): void {
    this.pinned = new Set(modelIds);
  }

  private evict(): void {
    for (const id of [...this.ready.keys()]) {
      if (this.ready.size <= MAX_CACHED_MODELS) break;
      if (this.pinned.has(id)) continue;
      this.ready.get(id)!.destroy();
      this.ready.delete(id);
      this.actors.delete(id);
      this.unregister.get(id)?.();
      this.unregister.delete(id);
    }
  }

  /** Everything compile needs for a set of models / backgrounds (probes missing calibrations). */
  async compileContext(modelIds: Iterable<string>, backgroundIds: Iterable<string>): Promise<CompileContext> {
    const ctx: CompileContext = { models: {}, calibrations: {}, backgrounds: {} };
    await Promise.all([
      ...[...new Set(modelIds)].map(async (id) => {
        const [entry, cal] = await Promise.all([this.model(id), this.calibration(id)]);
        ctx.models[id] = { motions: entry.motions, expressions: entry.expressions.map((e) => e.name) };
        ctx.calibrations[id] = cal;
      }),
      ...[...new Set(backgroundIds)].map(async (id) => {
        const [b, g] = await Promise.all([this.background(id), this.ground(id)]);
        ctx.backgrounds[id] = { width: b.width ?? 2048, height: b.height ?? 1119, setting: b.setting, ...(g ? { ground: g } : {}) };
      }),
    ]);
    return ctx;
  }
}
