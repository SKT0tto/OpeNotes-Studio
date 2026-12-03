/** One-time engine bootstrap. Order matters: Core -> configure -> plugin -> models. */
import { extensions } from 'pixi.js';
import { clampCubismMemoryMB } from '@shared/cubismHeap';
import { loadCubismCore, loadLegacyCore } from './cubismCore';
import { UniversalLive2DPipe } from './live2dPipe';

type CubismModule = typeof import('untitled-pixi-live2d-engine/cubism');
type LegacyModule = typeof import('untitled-pixi-live2d-engine/cubism-legacy');
/** What an actor needs from either runtime (both bundles share one set of typings). */
export type EngineRuntime = Pick<CubismModule, 'Live2DModel' | 'MotionPriority'>;

let mod: Promise<CubismModule> | null = null;
let legacy: Promise<LegacyModule> | null = null;
let pipeAdded = false;

/**
 * Our render pipe draws the models of both runtimes (see live2dPipe). Registered once, with the first runtime, before any renderer
 * exists; it replaces the engine's own `Live2DPlugin`, which only recognises models of its own bundle.
 */
function addPipe(): void {
  if (pipeAdded) return;
  pipeAdded = true;
  extensions.add(UniversalLive2DPipe);
}

/**
 * Load Cubism Core, then (and only then) import and initialise the Live2D engine.
 *
 * `memoryMB` (studio.config.json `cubismMemoryMB` / env CUBISM_MEMORY_MB, delivered by /api/health) sizes the Core heap. It only takes
 * effect on the FIRST call, before any model exists: the Core re-allocates its heap when it runs out, and models created earlier
 * would then render frozen (see shared/cubismHeap). Every entry point (play page, stage lab, actor lab) passes it on its first call.
 */
export function ensureRuntime(coreUrl: string, memoryMB?: number): Promise<CubismModule> {
  mod ??= (async () => {
    await loadCubismCore(coreUrl);
    const m = await import('untitled-pixi-live2d-engine/cubism');
    // Dev builds only: tests force a tiny heap to prove the re-allocation guard (the configured value is never below 64).
    const forced = import.meta.env.DEV ? (globalThis as { __cubismMemoryMB?: number }).__cubismMemoryMB : undefined;
    m.configureCubismSDK({ memorySizeMB: forced ?? clampCubismMemoryMB(memoryMB) });
    addPipe();
    return m;
  })();
  mod.catch(() => (mod = null));
  return mod;
}

/**
 * Cubism 2 runtime for Girls Band Party models, loaded on first use: the user-supplied `live2d.min.js` (never bundled, never fetched
 * from anywhere else), then the engine's legacy bundle. Draws through the pipe registered by `ensureRuntime`.
 */
export function ensureLegacyRuntime(url = '/vendor/live2d.min.js'): Promise<EngineRuntime> {
  legacy ??= (async () => {
    await loadLegacyCore(url);
    const m = await import('untitled-pixi-live2d-engine/cubism-legacy');
    addPipe();
    return m;
  })();
  legacy.catch(() => (legacy = null));
  return legacy as unknown as Promise<EngineRuntime>;
}
