/** Geometry of the stand-in for a model that cannot be loaded here (see MissingModel.ts); pure, no Pixi. */
import type { Calibration } from '@shared/schema/calibration';

/** Model-local canvas of the stand-in (pixels, origin top-left): a standing figure about 7 heads tall. */
export const STAND_BODY = { x: 280, y: 120, w: 440, h: 1880 };
export const STAND_HEAD = { x: 380, y: 140, w: 240, h: 270 };

/** Geometry the stage places the stand-in with (never saved: the real model is probed once it can be loaded). */
export function placeholderCalibration(modelId: string): Calibration {
  return {
    version: 1,
    modelId,
    bounds: { ...STAND_BODY },
    ground: { x: STAND_BODY.x + STAND_BODY.w / 2, y: STAND_BODY.y + STAND_BODY.h },
    totalHeight: STAND_BODY.h,
    head: { bbox: { ...STAND_HEAD }, center: { x: STAND_HEAD.x + STAND_HEAD.w / 2, y: STAND_HEAD.y + STAND_HEAD.h / 2 }, height: STAND_HEAD.h },
    headSign: 0,
    bodySign: 0,
    eyeSign: 0,
    hasEyeBallX: false,
    verified: false,
    probedAt: new Date(0).toISOString(),
  };
}

