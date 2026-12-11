/** The end credit: "Made by" and the OpeNotes Studio wordmark on black, fading in and out. */

/** Load the studio's wordmark (null if the studio is too old to give it, or it fails to load). */
export async function loadWordmark(url: string | undefined): Promise<HTMLImageElement | null> {
  if (!url) return null;
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

const FADE = 0.6;

/** Paint the credit at `t` seconds into it (of `length`) onto a W×H canvas. */
export function paintOutro(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, W: number, H: number, t: number, length: number): void {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const a = Math.max(0, Math.min(1, t / FADE, (length - t) / FADE));
  ctx.globalAlpha = a * a * (3 - 2 * a);
  const s = H / 1080;
  const lw = Math.min(W * 0.42, 780 * s);
  const lh = logo ? (lw * (logo.naturalHeight || 180)) / (logo.naturalWidth || 1330) : 0;
  const top = H / 2 - (lh + 54 * s) / 2;
  ctx.fillStyle = 'rgba(230, 233, 239, 0.72)';
  ctx.font = `${Math.round(30 * s)}px "Noto Sans SC", "Microsoft YaHei", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${Math.round(6 * s)}px`;
  if (logo) {
    ctx.fillText('MADE BY', W / 2, top);
    ctx.drawImage(logo, (W - lw) / 2, top + 54 * s, lw, lh);
  } else {
    ctx.fillText('MADE BY', W / 2, H / 2 - 50 * s);
    ctx.fillStyle = '#fff';
    ctx.font = `600 ${Math.round(64 * s)}px "Noto Sans SC", "Microsoft YaHei", sans-serif`;
    ctx.fillText('OpeNotes Studio', W / 2, H / 2);
  }
  ctx.restore();
}
