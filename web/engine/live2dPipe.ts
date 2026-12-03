/**
 * One Pixi render pipe for both Live2D runtimes. The engine's two bundles (Cubism 3+ `cubism`, Cubism 2 `cubism-legacy`) each ship a
 * pipe named "live2d" that recognises models with `instanceof` its own Live2DModel class, so with one registered the other bundle's
 * models would be taken for "prepare" instructions. This pipe dispatches on behaviour instead: anything with `renderLive2D` is a
 * model, anything with `prepare` is the engine's prepare instruction. Same steps as the engine's own pipe otherwise.
 */
import { ExtensionType, type InstructionSet, type Renderer } from 'pixi.js';

interface ModelLike {
  visible: boolean;
  alpha: number;
  renderLive2D(renderer: Renderer): void;
}
interface PrepareLike {
  prepare(): void;
}

/** Put `UNPACK_FLIP_Y_WEBGL` back to Pixi's default (off) after a Live2D model may have turned it on. */
export function restoreUnpackFlip(renderer: unknown): void {
  const gl = (renderer as { gl?: WebGLRenderingContext }).gl;
  gl?.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
}

const isModel = (x: unknown): x is ModelLike => typeof (x as ModelLike | null)?.renderLive2D === 'function';

export class UniversalLive2DPipe {
  static extension = { type: [ExtensionType.WebGLPipes], name: 'live2d' } as const;

  constructor(private readonly renderer: Renderer) {}

  addPrepare(prepare: () => void, instructionSet: InstructionSet): void {
    const pipes = this.renderer.renderPipes as unknown as { batch?: { break?(s: InstructionSet): void } };
    pipes.batch?.break?.(instructionSet);
    instructionSet.add({ renderPipeId: 'live2d', action: 'prepare', canBundle: false, prepare } as never);
  }

  addRenderable(model: unknown, instructionSet: InstructionSet): void {
    const pipes = this.renderer.renderPipes as unknown as { batch?: { break?(s: InstructionSet): void } };
    pipes.batch?.break?.(instructionSet);
    instructionSet.add(model as never);
  }

  execute(instruction: unknown): void {
    if (!isModel(instruction)) {
      (instruction as PrepareLike).prepare();
      return;
    }
    if (!instruction.visible || instruction.alpha <= 0) return;
    instruction.renderLive2D(this.renderer);
    // A Cubism 2 model uploads its textures with UNPACK_FLIP_Y on and leaves it on; Pixi never sets it, so every texture uploaded
    // afterwards (a background, a costume of another model) would come out upside down.
    restoreUnpackFlip(this.renderer);
  }

  updateRenderable(): void {}
  destroyRenderable(): void {}
  validateRenderable(): boolean {
    return false;
  }
  destroy(): void {}
}
