/**
 * Geometry of the overlays drawn over the stage (dialogue area, place-name banner, HUD marks), in pixels of a W x H stage. Every size in
 * the style is a share of the stage height. The DOM layers of the player (`DialogBox`, `HudLayer`) and the canvas painter of the offline
 * renderer (`web/engine/offline/overlayPaint.ts`) both place their parts with these functions, so the two cannot drift apart.
 */
import type { RenderState, SubtitleRender, UiStyle } from '../timeline/types';

type Dialog = UiStyle['dialog'];
type Hud = UiStyle['hud'];
type Location = UiStyle['location'];

export const OVERLAY_FONT = '"Noto Sans SC","Source Han Sans SC","HarmonyOS Sans SC","Microsoft YaHei UI","Microsoft YaHei","PingFang SC",sans-serif';

export const hexRgb = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
};

/** Accent colour of the Girls Band Party theme. */
export const GBP_PINK = '#FF3B72';

/** Width of the side bars when the stage is wider than 16:9. */
export const sideBar = (W: number, H: number): number => Math.max(0, (W - (H * 16) / 9) / 2);

/** The text shadow of the dialogue lines and names. */
export function dialogShadow(d: Dialog, H: number): { dy: number; blur: number; color: string } {
  return { dy: Math.max(1, H / 1080), blur: Math.max(2, (2 * H) / 1080), color: `rgba(0,0,0,${d.shadowAlpha})` };
}

/** Default ("ournotes") theme: positions of the gradient, name, rule and text column. `shiftUp` = rows an expanded line moves the area up by. */
export function dialogGeometry(d: Dialog, W: number, H: number, shiftUp: number) {
  // Wider than 16:9: the text column keeps its place relative to the 16:9 centre area instead of hugging the left edge.
  const ox = sideBar(W, H);
  const up = shiftUp * d.lineHeight;
  const gy0 = d.gradientY0 - up;
  return {
    ox,
    up,
    gradient: {
      top: gy0 * H,
      /** Where the colour reaches `maxAlpha` (it stays solid below). */
      solidFrom: (d.gradientY1 - up) * H,
      /** CSS stop of the solid colour, in % of the gradient's height. */
      solidPct: ((d.gradientY1 - d.gradientY0) / (1 - gy0)) * 100,
      rgb: hexRgb(d.color),
      maxAlpha: d.maxAlpha,
    },
    name: { left: d.nameLeft * H + ox, baseline: (d.nameBaseline - up) * H, size: d.nameSize * H, weight: d.nameWeight, color: d.nameColor },
    rule: { left: d.ruleLeft * H + ox, top: (d.ruleY - up) * H, width: d.ruleLength * H, height: Math.max(1, d.ruleThickness * H), color: d.ruleColor, rgb: hexRgb(d.ruleColor) },
    text: { left: d.textLeft * H + ox, top: (d.textTop - up) * H, width: d.textWidth * H, size: d.textSize * H, lineHeight: d.lineHeight * H, weight: d.textWeight },
  };
}

/** Gradient opacity under the memory glow: fades towards `glowDialogAlpha`. The opaque text window of the gbp theme stays as it is. */
export function dialogGradientOpacity(ui: UiStyle, glow: number): number {
  if (ui.dialog.theme === 'gbp') return 1;
  return 1 - (1 - ui.fx.glowDialogAlpha) * Math.min(1, Math.max(0, glow));
}

/** "Plate" theme: the rounded panel, the name plate and the text box. */
export function plateGeometry(W: number, H: number) {
  return {
    panel: { left: 0.06 * W, right: 0.94 * W, bottom: 0.95 * H, height: 0.2 * H, radius: 0.013 * H },
    name: { left: 0.09 * W, bottom: H - 0.23 * H, size: 0.03 * H },
    text: { left: 0.1 * W, right: 0.9 * W, bottom: H - 0.07 * H, size: 0.034 * H, lineHeight: 0.034 * H * 1.6, letterSpacing: 0.034 * H * 0.04 },
    marker: { right: 0.92 * W, bottom: H - 0.075 * H, size: 0.026 * H },
  };
}

/**
 * Girls Band Party theme, measured on a 1920x1080 capture: a white, slightly see-through text window (x 196-1724, y 828-1047) with a pink
 * name tab over its top-left corner (y 778-848) and dark grey text. Text position, size and width come from the style (the "gbp" preset),
 * so the shared line layout still decides the rows; an expanded 4+ row line grows the window upwards.
 */
export function gbpGeometry(d: Dialog, W: number, H: number, shiftUp: number) {
  const u = (v: number) => (v / 1080) * H;
  const ox = sideBar(W, H);
  const up = shiftUp * d.lineHeight * H;
  const left = ox + u(196);
  const width = u(1528);
  const top = u(828) - up;
  const line = Math.max(1, u(2));
  const nameSize = d.nameSize * H;
  return {
    window: { left, top, width, height: u(1047) - top, radius: u(18), line, fill: 'rgba(255,255,255,.88)', stroke: 'rgba(255,255,255,.95)', shadow: { dy: u(3), blur: u(10), color: 'rgba(0,0,0,.18)' } },
    /** The tab: pink, rounded on the left, two white slanted stripes (`stripes`: from/to, measured back from the end of a 110deg gradient line). */
    name: {
      left,
      top: u(778) - up,
      height: u(70),
      minWidth: u(463),
      padLeft: d.nameLeft * H + ox - left,
      padRight: 3.6 * nameSize,
      size: nameSize,
      weight: 500,
      letterSpacing: 0.04 * nameSize,
      radius: [u(14), u(6), u(6), u(14)],
      ring: line,
      fill: GBP_PINK,
      color: '#fff',
      stripeDeg: 110,
      stripeColor: 'rgba(255,255,255,.85)',
      stripes: [[3.1 * nameSize, 2.75 * nameSize], [2.35 * nameSize, 2 * nameSize]],
    },
    text: { left: d.textLeft * H + ox, top: d.textTop * H - up, width: d.textWidth * H, size: d.textSize * H, lineHeight: d.lineHeight * H, weight: d.textWeight, color: '#4E4E4C' },
    marker: { left: left + width - u(64), top: u(996), size: u(28), color: GBP_PINK },
  };
}

/** Girls Band Party menu tab (x 1698 to the right edge, y 18-146 on the same capture): "菜单 ▶" flush with the right edge of the stage. */
export function gbpMenuGeometry(W: number, H: number) {
  const u = (v: number) => (v / 1080) * H;
  const ox = sideBar(W, H);
  const line = Math.max(1, u(3));
  return {
    /** Side bar inside the tab when the stage is wider than 16:9; the label stays centred left of it. */
    ox,
    left: W - ox - u(222),
    top: u(18),
    /** Runs past the right edge by one border, so no border shows there. */
    width: u(222) + ox + line,
    height: u(128),
    radius: u(16),
    border: line,
    stops: [[0, '#CBE7FA'], [0.45, '#E6F3FB'], [1, '#F2F4F3']] as Array<[number, string]>,
    shadow: { dy: u(2), blur: u(8), color: 'rgba(0,0,0,.2)' },
    color: '#4C5050',
    weight: 500,
    gap: u(22),
    label: { text: '菜单', size: u(36), letterSpacing: 0.06 * u(36) },
    arrow: { text: '▶', size: u(22) },
  };
}

/** Place-name banner at its current phase, or null when none is shown. */
export function bannerGeometry(loc: NonNullable<RenderState['location']>, l: Location, W: number, H: number) {
  const dist = l.slideDistance * H;
  const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
  const k = loc.phase === 'in' ? easeOut(loc.progress) : loc.phase === 'hold' ? 1 : 1 - loc.progress;
  const dx = loc.phase === 'in' ? (1 - k) * dist : loc.phase === 'out' ? -loc.progress * dist : 0;
  const width = 2 * l.fadeHalf * H;
  return {
    opacity: k,
    dx,
    centerX: W / 2 + dx,
    top: (l.centerY - l.height / 2) * H,
    height: l.height * H,
    width,
    /** Solid part of the horizontal gradient, in % from each end. */
    solidPct: ((l.fadeHalf - l.solidHalf) / (2 * l.fadeHalf)) * 100,
    rgb: hexRgb(l.color),
    alpha: l.alpha,
    text: { size: l.textSize * H, color: l.textColor, stroke: Math.max(1, (2 * H) / 1080), strokeColor: l.strokeColor, letterSpacing: 0.06 * l.textSize * H },
    shadow: { dy: Math.max(1, H / 540), blur: Math.max(2, H / 270), color: 'rgba(0,0,0,.45)' },
  };
}

/** Pure black on screen: a fade key at full strength, or the black phase of a dip / scene change lead-in (the menu button hides then). */
export function isBlackout(state: Pick<RenderState, 'fade' | 'transition'>): boolean {
  const tr = state.transition;
  return state.fade.alpha > 0.95 || (tr !== null && (tr.kind === 'scene_black' || tr.kind === 'dip_black') && tr.seconds >= tr.pause + tr.out - 1e-6);
}

/** The round menu button and the auto-play mark. */
export function hudGeometry(h: Hud, W: number, H: number) {
  const d = h.menuDiameter * H;
  const ad = h.autoDiameter * H;
  return {
    menu: { cx: W - h.menuRight * H, cy: h.menuTop * H, d, border: Math.max(1, (2 * H) / 1080), barW: d * 0.42, barH: Math.max(2, d * 0.055), gap: d * 0.1 },
    auto: { cx: W - h.autoRight * H, cy: h.autoTop * H, d: ad },
  };
}

/** Which HUD marks show. `uiHidden`: the viewer hid the interface. */
export function hudVisibility(h: Hud, dialogShown: boolean, blackout: boolean, uiHidden = false): { menu: boolean; auto: boolean } {
  const hide = h.hideUi || uiHidden;
  return { menu: h.menuVisible && !hide && !(h.menuHideOnBlack && blackout), auto: h.autoVisible && !hide && (!h.autoFollowsDialog || dialogShown) };
}

/** Rotation of the auto-play mark: it turns with the project clock. */
export const autoSpin = (t: number, h: Hud): number => (t * h.autoSpinDegPerSec) % 360;

/** Names shown for a beat: "A & B" for co-speakers, "<name>的声音" for off-screen voices; null for narration or an unknown speaker. */
export function speakerLabel(
  sub: SubtitleRender,
  d: Dialog,
  speakerOf: (castId: string | null) => { name: string; color: string } | null,
): { text: string; color: string } | null {
  if (sub.kind !== 'dialogue') return null;
  const main = speakerOf(sub.speakerId);
  if (!main) return null;
  const all = [main, ...sub.coSpeakers.map((id) => speakerOf(id)).filter((x): x is { name: string; color: string } => !!x)];
  let text = all.map((s) => s.name).join(d.multiSeparator);
  if (sub.variant === 'offscreen') text = d.offscreenNameTemplate.replace('{name}', text);
  return { text, color: main.color };
}

/** The plate theme's text so far (a monologue gets its brackets unless it brings its own). */
export function plateText(sub: SubtitleRender, d: Dialog, count: number): string {
  const wrap = sub.variant === 'monologue' && d.monologueBrackets && !/^[（(]/.test(sub.text);
  const shown = [...sub.text].slice(0, count).join('');
  return wrap ? `（${shown}${count >= sub.totalChars ? '）' : ''}` : shown;
}
