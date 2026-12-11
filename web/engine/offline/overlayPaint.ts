/**
 * Canvas 2D painter of the overlays the player shows as DOM (`DialogBox`, the place-name banner and HUD marks of `HudLayer`), for the
 * offline renderer: a canvas grab cannot see DOM. Every position comes from `shared/style/overlayLayout`, the same functions the DOM
 * layers use; the default theme draws the explicit rows of `dialogView`, as the DOM does.
 */
import { dialogView } from '@shared/style/dialogLayout';
import {
  OVERLAY_FONT, autoSpin, bannerGeometry, dialogGeometry, dialogGradientOpacity, dialogShadow, gbpGeometry, gbpMenuGeometry, hudGeometry, hudVisibility, isBlackout, plateGeometry, plateText, speakerLabel,
} from '@shared/style/overlayLayout';
import type { RenderState } from '@shared/timeline/types';

export type SpeakerOf = (castId: string | null) => { name: string; color: string } | null;

/** The auto-play mark (24 x 24 view box), as in HudLayer's SVG. */
const AUTO_PATHS = ['M20 12a8 8 0 0 0-13.7-5.6', 'M5.5 3.2v3.6h3.6', 'M4 12a8 8 0 0 0 13.7 5.6', 'M18.5 20.8v-3.6h-3.6'];
let autoPaths: Path2D[] | null = null;

const font = (weight: number | string, size: number) => `${weight} ${size}px ${OVERLAY_FONT}`;

/** Baseline of a single text line set in a CSS line box of height `lineHeight` whose top is `top` (half-leading above and below). */
function baselineIn(ctx: CanvasRenderingContext2D, top: number, lineHeight: number): number {
  const m = ctx.measureText('国');
  const a = m.fontBoundingBoxAscent;
  const d = m.fontBoundingBoxDescent;
  return top + (lineHeight - (a + d)) / 2 + a;
}

function withShadow(ctx: CanvasRenderingContext2D, s: { dy: number; blur: number; color: string }, draw: () => void): void {
  ctx.save();
  ctx.shadowColor = s.color;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = s.dy;
  ctx.shadowBlur = s.blur;
  draw();
  ctx.restore();
}

export interface OverlayOptions {
  /** Draw the menu button and the auto-play mark. */
  hud: boolean;
  /** The auto-play mark is drawn as "on" (the player's automatic advance). */
  autoOn?: boolean;
}

/** Paint the overlays of `state` onto `ctx` (a W x H canvas that already holds the stage picture). */
export function paintOverlay(ctx: CanvasRenderingContext2D, state: RenderState, speakerOf: SpeakerOf, W: number, H: number, opts: OverlayOptions): void {
  const ui = state.ui;
  if (!ui.hud.hideUi) {
    if (state.location) paintBanner(ctx, state, W, H);
    if (state.subtitle) paintDialog(ctx, state, speakerOf, W, H);
  }
  if (opts.hud) paintHud(ctx, state, W, H, opts.autoOn ?? true);
}

function paintDialog(ctx: CanvasRenderingContext2D, state: RenderState, speakerOf: SpeakerOf, W: number, H: number): void {
  const sub = state.subtitle!;
  const d = state.ui.dialog;
  const nm = speakerLabel(sub, d, speakerOf);
  const shadow = dialogShadow(d, H);
  if (d.theme === 'plate') {
    paintPlate(ctx, state, nm, W, H);
    return;
  }
  const view = dialogView(sub.text, sub.variant, d, sub.visibleChars, sub.totalChars, !!sub.expand);
  if (d.theme === 'gbp') {
    paintGbp(ctx, state, nm, view, W, H);
    return;
  }
  const g = dialogGeometry(d, W, H, view.shiftUp);
  ctx.save();
  // gradient band: transparent at its top, solid from `solidFrom` down to the bottom edge
  ctx.globalAlpha = dialogGradientOpacity(state.ui, state.fx.glow);
  const span = Math.max(1e-6, H - g.gradient.top);
  const grad = ctx.createLinearGradient(0, g.gradient.top, 0, H);
  grad.addColorStop(0, `rgba(${g.gradient.rgb},0)`);
  grad.addColorStop(Math.min(1, Math.max(0, (g.gradient.solidFrom - g.gradient.top) / span)), `rgba(${g.gradient.rgb},${g.gradient.maxAlpha})`);
  grad.addColorStop(1, `rgba(${g.gradient.rgb},${g.gradient.maxAlpha})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, g.gradient.top, W, H - g.gradient.top);
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  if (nm) {
    ctx.font = font(g.name.weight, g.name.size);
    ctx.fillStyle = g.name.color;
    withShadow(ctx, shadow, () => ctx.fillText(nm.text, g.name.left, g.name.baseline));
    const rule = ctx.createLinearGradient(g.rule.left, 0, g.rule.left + g.rule.width, 0);
    rule.addColorStop(0, g.rule.color);
    rule.addColorStop(0.55, g.rule.color);
    rule.addColorStop(1, `rgba(${g.rule.rgb},0)`);
    ctx.fillStyle = rule;
    ctx.fillRect(g.rule.left, g.rule.top, g.rule.width, g.rule.height);
  }
  ctx.font = font(g.text.weight, g.text.size);
  ctx.fillStyle = '#fff';
  const base = baselineIn(ctx, g.text.top, g.text.lineHeight);
  withShadow(ctx, shadow, () => {
    view.rows.forEach((row, i) => ctx.fillText(row, g.text.left, base + i * g.text.lineHeight));
  });
}

/** Girls Band Party theme: white text window, pink name tab, dark text and the pink marker of a finished line. */
function paintGbp(ctx: CanvasRenderingContext2D, state: RenderState, nm: { text: string } | null, view: { rows: string[]; shiftUp: number }, W: number, H: number): void {
  const sub = state.subtitle!;
  const { window: w, name: n, text: t, marker: m } = gbpGeometry(state.ui.dialog, W, H, view.shiftUp);
  const box = () => {
    ctx.beginPath();
    ctx.roundRect(w.left, w.top, w.width, w.height, w.radius);
  };
  // a CSS box-shadow is cut out under its box; the window is see-through, so the same has to happen here
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.roundRect(w.left, w.top, w.width, w.height, w.radius);
  ctx.clip('evenodd');
  ctx.fillStyle = '#000';
  withShadow(ctx, w.shadow, () => {
    box();
    ctx.fill();
  });
  ctx.restore();
  ctx.save();
  box();
  ctx.fillStyle = w.fill;
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(w.left + w.line / 2, w.top + w.line / 2, w.width - w.line, w.height - w.line, w.radius - w.line / 2);
  ctx.lineWidth = w.line;
  ctx.strokeStyle = w.stroke;
  ctx.stroke();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  if (nm) {
    ctx.save();
    ctx.font = font(n.weight, n.size);
    ctx.letterSpacing = `${n.letterSpacing}px`;
    const width = Math.max(n.minWidth, n.padLeft + ctx.measureText(nm.text).width + n.padRight);
    ctx.beginPath();
    ctx.roundRect(n.left - n.ring, n.top - n.ring, width + 2 * n.ring, n.height + 2 * n.ring, n.radius.map((r) => r + n.ring));
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(n.left, n.top, width, n.height, n.radius);
    ctx.fillStyle = n.fill;
    ctx.fill();
    // the CSS gradient line: through the centre at `stripeDeg`, long enough to reach the corners
    const a = (n.stripeDeg * Math.PI) / 180;
    const len = Math.abs(width * Math.sin(a)) + Math.abs(n.height * Math.cos(a));
    const cx = n.left + width / 2;
    const cy = n.top + n.height / 2;
    const dx = (Math.sin(a) * len) / 2;
    const dy = (-Math.cos(a) * len) / 2;
    const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    for (const [from, to] of n.stripes) {
      grad.addColorStop(1 - from! / len, 'rgba(255,255,255,0)');
      grad.addColorStop(1 - from! / len, n.stripeColor);
      grad.addColorStop(1 - to! / len, n.stripeColor);
      grad.addColorStop(1 - to! / len, 'rgba(255,255,255,0)');
    }
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.fillStyle = n.color;
    ctx.fillText(nm.text, n.left + n.padLeft, baselineIn(ctx, n.top, n.height));
    ctx.restore();
  }
  ctx.font = font(t.weight, t.size);
  ctx.fillStyle = t.color;
  const base = baselineIn(ctx, t.top, t.lineHeight);
  view.rows.forEach((row, i) => ctx.fillText(row, t.left, base + i * t.lineHeight));
  if (sub.visibleChars >= sub.totalChars) {
    ctx.font = font(400, m.size);
    ctx.fillStyle = m.color;
    ctx.fillText('▼', m.left, baselineIn(ctx, m.top, m.size));
  }
  ctx.restore();
}

function paintPlate(ctx: CanvasRenderingContext2D, state: RenderState, nm: { text: string; color: string } | null, W: number, H: number): void {
  const sub = state.subtitle!;
  const d = state.ui.dialog;
  const p = plateGeometry(W, H);
  const shadow = dialogShadow(d, H);
  ctx.save();
  const top = p.panel.bottom - p.panel.height;
  const grad = ctx.createLinearGradient(0, top, 0, p.panel.bottom);
  grad.addColorStop(0, 'rgba(34,40,62,.82)');
  grad.addColorStop(1, 'rgba(20,24,40,.9)');
  ctx.shadowColor = 'rgba(0,0,0,.45)';
  ctx.shadowOffsetY = 6;
  ctx.shadowBlur = 24;
  ctx.beginPath();
  ctx.roundRect(p.panel.left, top, p.panel.right - p.panel.left, p.panel.height, p.panel.radius);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255,255,255,.55)';
  ctx.stroke();
  ctx.restore();
  if (nm) {
    ctx.save();
    ctx.font = font(700, p.name.size);
    ctx.letterSpacing = `${0.08 * p.name.size}px`;
    const tw = ctx.measureText(nm.text).width;
    const padX = 1.4 * p.name.size;
    const padY = 0.2 * p.name.size;
    const lh = p.name.size * 1.2;
    const w = tw + 2 * padX;
    const h = lh + 2 * padY + 4;
    const y = p.name.bottom - h;
    ctx.beginPath();
    ctx.roundRect(p.name.left, y, w, h, [h / 2, h / 2, h / 2, 4]);
    ctx.fillStyle = nm.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    const base = baselineIn(ctx, y + 2 + padY, lh);
    withShadow(ctx, shadow, () => ctx.fillText(nm.text, p.name.left + padX, base));
    ctx.restore();
  }
  // text: wraps at the box width (pre-wrap, character by character), bottom-aligned
  ctx.save();
  ctx.font = font(400, p.text.size);
  ctx.letterSpacing = `${p.text.letterSpacing}px`;
  const maxW = p.text.right - p.text.left;
  const rows: string[] = [];
  for (const para of plateText(sub, d, sub.visibleChars).split('\n')) {
    let row = '';
    for (const ch of para) {
      if (row && ctx.measureText(row + ch).width > maxW) {
        rows.push(row);
        row = ch;
      } else row += ch;
    }
    rows.push(row);
  }
  ctx.fillStyle = '#fff';
  const top0 = p.text.bottom - rows.length * p.text.lineHeight;
  const base = baselineIn(ctx, top0, p.text.lineHeight);
  withShadow(ctx, shadow, () => rows.forEach((r, i) => ctx.fillText(r, p.text.left, base + i * p.text.lineHeight)));
  if (sub.visibleChars >= sub.totalChars) {
    ctx.font = font(400, p.marker.size);
    ctx.textAlign = 'right';
    ctx.fillText('▼', p.marker.right, p.marker.bottom - p.marker.size * 0.25);
  }
  ctx.restore();
}

function paintBanner(ctx: CanvasRenderingContext2D, state: RenderState, W: number, H: number): void {
  const g = bannerGeometry(state.location!, state.ui.location, W, H);
  if (g.opacity <= 0.001) return;
  ctx.save();
  ctx.globalAlpha = g.opacity;
  const x0 = g.centerX - g.width / 2;
  const grad = ctx.createLinearGradient(x0, 0, x0 + g.width, 0);
  const s = g.solidPct / 100;
  grad.addColorStop(0, `rgba(${g.rgb},0)`);
  grad.addColorStop(s, `rgba(${g.rgb},${g.alpha})`);
  grad.addColorStop(1 - s, `rgba(${g.rgb},${g.alpha})`);
  grad.addColorStop(1, `rgba(${g.rgb},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(x0, g.top, g.width, g.height);
  ctx.font = font(500, g.text.size);
  ctx.letterSpacing = `${g.text.letterSpacing}px`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // canvas letter-spacing, like CSS, also follows the last character, so centring the run matches the DOM
  const x = g.centerX;
  const base = baselineIn(ctx, g.top + (g.height - g.text.size) / 2, g.text.size);
  const text = state.location!.text;
  // text-shadow under the stroked text, then the stroke (outer half visible: paint-order stroke fill), then the fill
  withShadow(ctx, g.shadow, () => {
    ctx.lineJoin = 'round';
    ctx.lineWidth = g.text.stroke;
    ctx.strokeStyle = g.text.strokeColor;
    ctx.strokeText(text, x, base);
  });
  ctx.fillStyle = g.text.color;
  ctx.fillText(text, x, base);
  ctx.restore();
}

function paintHud(ctx: CanvasRenderingContext2D, state: RenderState, W: number, H: number, autoOn: boolean): void {
  const h = state.ui.hud;
  const geo = hudGeometry(h, W, H);
  const vis = hudVisibility(h, state.subtitle !== null, isBlackout(state));
  if (vis.menu && state.ui.dialog.theme === 'gbp') paintGbpMenu(ctx, W, H);
  else if (vis.menu) {
    const m = geo.menu;
    ctx.save();
    const grad = ctx.createLinearGradient(0, m.cy - m.d / 2, 0, m.cy + m.d / 2);
    grad.addColorStop(0, h.menuColorTop);
    grad.addColorStop(1, h.menuColorBottom);
    ctx.beginPath();
    ctx.arc(m.cx, m.cy, m.d / 2 - m.border / 2, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = m.border;
    ctx.strokeStyle = h.menuRing;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    const total = 3 * m.barH + 2 * m.gap;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.roundRect(m.cx - m.barW / 2, m.cy - total / 2 + i * (m.barH + m.gap), m.barW, m.barH, 2);
      ctx.fill();
    }
    ctx.restore();
  }
  if (vis.auto) {
    const a = geo.auto;
    autoPaths ??= AUTO_PATHS.map((p) => new Path2D(p));
    ctx.save();
    ctx.globalAlpha = h.autoAlpha * (autoOn ? 1 : 0.45);
    ctx.translate(a.cx, a.cy);
    ctx.rotate((autoSpin(state.t, h) * Math.PI) / 180);
    ctx.scale(a.d / 24, a.d / 24);
    ctx.translate(-12, -12);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const p of autoPaths) ctx.stroke(p);
    ctx.restore();
  }
}

/** The "菜单 ▶" tab of the Girls Band Party theme. */
function paintGbpMenu(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const g = gbpMenuGeometry(W, H);
  ctx.save();
  ctx.fillStyle = '#fff';
  withShadow(ctx, g.shadow, () => {
    ctx.beginPath();
    ctx.roundRect(g.left, g.top, g.width, g.height, [g.radius, 0, 0, g.radius]);
    ctx.fill();
  });
  const b = g.border;
  const r = g.radius - b;
  const grad = ctx.createLinearGradient(0, g.top + b, 0, g.top + g.height - b);
  for (const [at, c] of g.stops) grad.addColorStop(at, c);
  ctx.beginPath();
  ctx.roundRect(g.left + b, g.top + b, g.width - 2 * b, g.height - 2 * b, [r, 0, 0, r]);
  ctx.fillStyle = grad;
  ctx.fill();
  // label and arrow centred between the left border and the side bar
  ctx.fillStyle = g.color;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const labelFont = font(g.weight, g.label.size);
  const arrowFont = font(g.weight, g.arrow.size);
  ctx.font = arrowFont;
  const aw = ctx.measureText(g.arrow.text).width;
  ctx.font = labelFont;
  ctx.letterSpacing = `${g.label.letterSpacing}px`;
  const lw = ctx.measureText(g.label.text).width;
  const inner = { left: g.left + b, right: g.left + g.width - b - g.ox };
  const x = (inner.left + inner.right - (lw + g.gap + aw)) / 2;
  ctx.fillText(g.label.text, x, baselineIn(ctx, g.top, g.height));
  ctx.letterSpacing = '0px';
  ctx.font = arrowFont;
  ctx.fillText(g.arrow.text, x + lw + g.gap, baselineIn(ctx, g.top, g.height));
  ctx.restore();
}
