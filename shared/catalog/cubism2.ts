/**
 * Cubism 2 (legacy, `.moc` / `model.json` / `.mtn`) helpers. Pure: GBP models are Cubism 2, everything else in the library is
 * Cubism 3+; the stage speaks Cubism 3 parameter ids (`ParamAngleX`) and these map them to the Cubism 2 ones (`PARAM_ANGLE_X`).
 */

/** `ParamAngleX` -> `PARAM_ANGLE_X`, `ParamEyeLOpen` -> `PARAM_EYE_L_OPEN`, `ParamMouthOpenY` -> `PARAM_MOUTH_OPEN_Y`. */
export function legacyParamId(id: string): string {
  if (/^PARAM_/.test(id)) return id;
  const body = id.replace(/^Param/, '');
  return `PARAM_${body.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/([A-Z])([A-Z][a-z])/g, '$1_$2').toUpperCase()}`;
}

/**
 * Ranges of the standard Cubism 2 parameters (the Cubism 2 Core does not report min / max). Values from the Cubism 2 standard
 * parameter list; anything else is treated as -1..1.
 */
export const LEGACY_PARAM_RANGE: Readonly<Record<string, { min: number; max: number; default: number }>> = {
  PARAM_ANGLE_X: { min: -30, max: 30, default: 0 },
  PARAM_ANGLE_Y: { min: -30, max: 30, default: 0 },
  PARAM_ANGLE_Z: { min: -30, max: 30, default: 0 },
  PARAM_BODY_ANGLE_X: { min: -10, max: 10, default: 0 },
  PARAM_BODY_ANGLE_Y: { min: -10, max: 10, default: 0 },
  PARAM_BODY_ANGLE_Z: { min: -10, max: 10, default: 0 },
  PARAM_EYE_BALL_X: { min: -1, max: 1, default: 0 },
  PARAM_EYE_BALL_Y: { min: -1, max: 1, default: 0 },
  PARAM_EYE_L_OPEN: { min: 0, max: 1, default: 1 },
  PARAM_EYE_R_OPEN: { min: 0, max: 1, default: 1 },
  PARAM_MOUTH_OPEN_Y: { min: 0, max: 1, default: 0 },
  PARAM_MOUTH_FORM: { min: -1, max: 1, default: 0 },
  PARAM_BREATH: { min: 0, max: 1, default: 0 },
};
export const legacyParamRange = (legacyId: string) => LEGACY_PARAM_RANGE[legacyId] ?? { min: -1, max: 1, default: 0 };

/** The Cubism 3 parameter ids the stage drives (facing overlay, lip-sync, probe, debug); a legacy actor exposes exactly these. */
export const STAGE_PARAM_IDS = [
  'ParamAngleX', 'ParamAngleY', 'ParamAngleZ', 'ParamBodyAngleX', 'ParamEyeBallX', 'ParamEyeBallY', 'ParamMouthOpenY', 'ParamBreath',
] as const;

export interface MtnMotion {
  fps: number;
  /** Frames of the longest curve. */
  frames: number;
  /** Seconds. */
  duration: number;
  fadeIn: number | null;
  fadeOut: number | null;
  /** Parameter id -> one value per frame. */
  curves: Map<string, number[]>;
}

/**
 * Parse a Cubism 2 `.mtn` text motion: `# comment`, `$fps=30`, `$fadein=500`, and `PARAM_ID=v0,v1,...` (one value per frame).
 * Unknown `$` keys and `VISIBLE:` / `PARTS_VISIBLE:` lines are kept out of the curves. Returns null for text that is no motion.
 */
export function parseMtn(text: string): MtnMotion | null {
  let fps = 30;
  let fadeIn: number | null = null;
  let fadeOut: number | null = null;
  const curves = new Map<string, number[]>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    if (key.startsWith('$')) {
      const n = Number(val);
      if (!Number.isFinite(n)) continue;
      if (key === '$fps' && n > 0) fps = n;
      else if (key === '$fadein') fadeIn = n;
      else if (key === '$fadeout') fadeOut = n;
      continue;
    }
    if (key.includes(':')) continue; // VISIBLE:PARTS_xxx / PARTS_VISIBLE: per-part visibility
    const values = val.split(',').map((v) => Number(v.trim())).filter((v) => Number.isFinite(v));
    if (values.length > 0) curves.set(key, values);
  }
  if (curves.size === 0) return null;
  const frames = Math.max(...[...curves.values()].map((v) => v.length));
  return { fps, frames, duration: frames / fps, fadeIn, fadeOut, curves };
}

/** First value and time-weighted mean of a per-frame curve (the shape `MotionStats` uses). */
export function frameStat(values: readonly number[] | undefined): { first: number; mean: number } | null {
  if (!values || values.length === 0) return null;
  return { first: values[0]!, mean: values.reduce((a, b) => a + b, 0) / values.length };
}

/** `.moc` header: the Cubism 2 runtime file starts with "moc" and a version byte (a Cubism 3 file starts with "MOC3"). */
export function checkMocHeader(head: Uint8Array): { ok: boolean; version: number; message?: string } {
  const ascii = String.fromCharCode(...head.subarray(0, 4));
  if (ascii === 'MOC3') return { ok: false, version: 0, message: '这是 Cubism 3+ 的 moc3 文件，却被 model.json（Cubism 2）引用' };
  if (head.length < 4 || ascii.slice(0, 3) !== 'moc') return { ok: false, version: 0, message: '不是有效的 Cubism 2 .moc 文件（缺少 moc 文件头）' };
  return { ok: true, version: head[3]! };
}
