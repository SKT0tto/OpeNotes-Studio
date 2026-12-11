/**
 * Dialogue area. Default theme "ournotes" follows the original: no frame, a full-width deep-purple gradient at the
 * bottom, a plain white name, a thin fading rule under it and the text (STYLE_REFERENCE 7.1). Theme "plate" is the
 * earlier rounded panel with a coloured name plate. Every size is a share of the stage height, so it scales with the
 * preview; the reveal itself is time-driven by evaluate(), so seeking shows exactly the right amount of text.
 * The default theme renders the explicit lines computed by `shared/style/dialogLayout` (`white-space: pre`), the same function the director
 * and the editor use to decide whether a line fits, so measurement and picture agree. An expanded line (`overflow: 'expand'`) grows down up to
 * three lines, moves the whole dialogue area up for 4-6 lines and scrolls with the typewriter beyond six.
 */
import { dialogView } from '@shared/style/dialogLayout';
import { dialogGeometry, dialogGradientOpacity, dialogShadow, gbpGeometry, OVERLAY_FONT, speakerLabel } from '@shared/style/overlayLayout';
import type { SubtitleRender, UiStyle } from '@shared/timeline/types';

export interface Speaker {
  name: string;
  /** CSS colour of the name plate (plate theme only). */
  color: string;
}

const FONT = OVERLAY_FONT;

export class DialogBox {
  readonly el = document.createElement('div');
  private readonly grad = document.createElement('div');
  private readonly name = document.createElement('div');
  private readonly baseline = document.createElement('i');
  private readonly rule = document.createElement('div');
  private readonly text = document.createElement('div');
  private readonly marker = document.createElement('div');
  private readonly ro: ResizeObserver;
  private ui: UiStyle['dialog'] | null = null;
  private shown = '';
  private hasName = false;
  private laidOutH = 0;
  /** Lines the dialogue area is currently moved up by (expanded lines of 4+ rows). */
  private shiftUp = 0;
  private plateColor = '#888';

  constructor(
    private readonly host: HTMLElement,
    private readonly speakerOf: (castId: string | null) => Speaker | null,
  ) {
    this.el.dataset.testid = 'dialog';
    this.grad.dataset.part = 'gradient';
    this.name.dataset.part = 'name';
    this.rule.dataset.part = 'rule';
    this.text.dataset.part = 'text';
    this.baseline.dataset.part = 'baseline';
    this.marker.dataset.part = 'next';
    this.marker.textContent = '▼';
    this.name.append(document.createTextNode(''), this.baseline);
    this.el.append(this.grad, this.name, this.rule, this.text, this.marker);
    Object.assign(this.el.style, { position: 'absolute', inset: '0', pointerEvents: 'none', display: 'none', overflow: 'hidden', fontFamily: FONT });
    Object.assign(this.baseline.style, { display: 'inline-block', width: '0', height: '0', verticalAlign: 'baseline' });
    host.appendChild(this.el);
    this.ro = new ResizeObserver(() => this.relayout());
    this.ro.observe(host);
  }

  private nameOf(sub: SubtitleRender, d: UiStyle['dialog']): { text: string; color: string } | null {
    return speakerLabel(sub, d, this.speakerOf);
  }

  /** `glow` (0..1) is the memory-glow strength on screen: the gradient fades towards `fx.glowDialogAlpha` of its opacity. */
  update(sub: SubtitleRender | null, ui: UiStyle, revealAll = false, glow = 0): void {
    const d = ui.dialog;
    // Shown for the whole line (gradient, name and rule from its first frame, text typing in); hiding is up to compile's hiddenDialog.
    if (ui.hud.hideUi || !sub) {
      this.el.style.display = 'none';
      return;
    }
    const wasHidden = this.el.style.display === 'none';
    this.el.style.display = '';
    const nm = this.nameOf(sub, d);
    const count = revealAll ? sub.totalChars : sub.visibleChars;
    const chars = [...sub.text];
    const wrap = sub.variant === 'monologue' && d.monologueBrackets && !/^[（(]/.test(sub.text);
    this.shown = chars.slice(0, count).join('');
    if (wrap) this.shown = `（${this.shown}${count >= sub.totalChars ? '）' : ''}`;
    // the default theme draws the explicit lines of the shared layout; an expanded 4+ row line moves the dialogue area up
    const view = d.theme === 'plate' ? null : dialogView(sub.text, sub.variant, d, count, sub.totalChars, !!sub.expand);
    const shiftUp = view?.shiftUp ?? 0;
    // Layout only when something that shapes it changed (style, name present, size, rows moved up): not on every frame / typed character.
    const relayout = wasHidden || this.ui !== d || this.hasName !== !!nm || this.laidOutH !== this.host.clientHeight || this.shiftUp !== shiftUp;
    this.ui = d;
    this.shiftUp = shiftUp;
    this.hasName = !!nm;
    this.plateColor = nm?.color ?? '#888';
    this.name.firstChild!.textContent = nm?.text ?? '';
    this.text.textContent = view ? view.rows.join('\n') : this.shown;
    this.el.dataset.theme = d.theme;
    this.el.dataset.kind = sub.kind;
    this.marker.hidden = count < sub.totalChars;
    if (relayout) this.relayout();
    this.grad.style.opacity = String(dialogGradientOpacity(ui, glow));
  }

  /** Position everything from the style values (shares of the stage height) and the host's current size. */
  private relayout(): void {
    const d = this.ui;
    const H = this.host.clientHeight;
    if (!d || H === 0 || this.el.style.display === 'none') return;
    this.laidOutH = H;
    const px = (v: number) => `${v * H}px`;
    const sh = dialogShadow(d, H);
    const shadow = `0 ${sh.dy}px ${sh.blur}px ${sh.color}`;
    if (d.theme === 'plate') {
      this.layoutPlate(px, shadow);
      return;
    }
    if (d.theme === 'gbp') {
      this.layoutGbp(d, H);
      return;
    }
    // positions shared with the offline renderer's canvas painter (shared/style/overlayLayout)
    const g = dialogGeometry(d, this.host.clientWidth, H, this.shiftUp);
    this.marker.style.cssText = 'display:none';
    this.grad.style.cssText = `position:absolute;left:0;right:0;top:${g.gradient.top}px;bottom:0;background:linear-gradient(to bottom,rgba(${g.gradient.rgb},0) 0%,rgba(${g.gradient.rgb},${g.gradient.maxAlpha}) ${g.gradient.solidPct}%,rgba(${g.gradient.rgb},${g.gradient.maxAlpha}) 100%)`;
    this.name.style.cssText = `position:absolute;display:${this.hasName ? 'block' : 'none'};left:${g.name.left}px;top:0;font-size:${g.name.size}px;line-height:${g.name.size}px;font-weight:${g.name.weight};color:${g.name.color};white-space:nowrap;text-shadow:${shadow}`;
    this.rule.style.cssText = `position:absolute;display:${this.hasName ? 'block' : 'none'};left:${g.rule.left}px;top:${g.rule.top}px;width:${g.rule.width}px;height:${g.rule.height}px;background:linear-gradient(to right,${g.rule.color} 0%,${g.rule.color} 55%,rgba(${g.rule.rgb},0) 100%)`;
    this.text.style.cssText = `position:absolute;left:${g.text.left}px;top:${g.text.top}px;width:${g.text.width}px;font-size:${g.text.size}px;line-height:${g.text.lineHeight}px;font-weight:${g.text.weight};color:#fff;white-space:pre;text-shadow:${shadow}`;
    // Exact baseline: measure where the zero-size inline box of the name sits, then shift the name onto the style's baseline y.
    if (this.hasName) {
      const off = this.baseline.getBoundingClientRect().bottom - this.name.getBoundingClientRect().top;
      this.name.style.top = `${g.name.baseline - off}px`;
    }
  }

  private layoutPlate(px: (v: number) => string, shadow: string): void {
    this.grad.style.cssText = `position:absolute;left:6%;right:6%;bottom:5%;height:${px(0.2)};border-radius:${px(0.013)};background:linear-gradient(180deg,rgba(34,40,62,.82),rgba(20,24,40,.9));border:1.5px solid rgba(255,255,255,.55);box-shadow:0 6px 24px rgba(0,0,0,.45)`;
    this.name.style.cssText = `position:absolute;display:${this.hasName ? 'block' : 'none'};left:9%;bottom:${px(0.23)};padding:.2em 1.4em;border-radius:999px 999px 999px 4px;background:${this.plateColor};color:#fff;font-weight:700;font-size:${px(0.03)};letter-spacing:.08em;border:2px solid rgba(255,255,255,.85);text-shadow:${shadow}`;
    this.rule.style.cssText = 'display:none';
    this.text.style.cssText = `position:absolute;left:10%;right:10%;bottom:${px(0.07)};font-size:${px(0.034)};line-height:1.6;letter-spacing:.04em;color:#fff;white-space:pre-wrap;text-shadow:${shadow}`;
    this.marker.style.cssText = `position:absolute;right:8%;bottom:${px(0.075)};font-size:${px(0.026)};color:#fff`;
  }

  /** Girls Band Party story screen: white text window, pink name tab over its top-left corner, dark grey text (`gbpGeometry`). */
  private layoutGbp(d: UiStyle['dialog'], H: number): void {
    const g = gbpGeometry(d, this.host.clientWidth, H, this.shiftUp);
    const { window: w, name: n, text: t, marker: m } = g;
    this.grad.style.cssText = `position:absolute;left:${w.left}px;width:${w.width}px;top:${w.top}px;height:${w.height}px;box-sizing:border-box;border-radius:${w.radius}px;background:${w.fill};border:${w.line}px solid ${w.stroke};box-shadow:0 ${w.shadow.dy}px ${w.shadow.blur}px ${w.shadow.color}`;
    const at = (v: number) => `calc(100% - ${v}px)`;
    const stops = n.stripes.map(([a, b]) => `transparent ${at(a!)},${n.stripeColor} ${at(a!)},${n.stripeColor} ${at(b!)},transparent ${at(b!)}`).join(',');
    this.name.style.cssText = `position:absolute;display:${this.hasName ? 'block' : 'none'};left:${n.left}px;top:${n.top}px;height:${n.height}px;min-width:${n.minWidth}px;box-sizing:border-box;padding:0 ${n.padRight}px 0 ${n.padLeft}px;font-size:${n.size}px;line-height:${n.height}px;font-weight:${n.weight};letter-spacing:${n.letterSpacing}px;color:${n.color};white-space:nowrap;background:linear-gradient(${n.stripeDeg}deg,${stops}),${n.fill};border-radius:${n.radius.map((r) => `${r}px`).join(' ')};box-shadow:0 0 0 ${n.ring}px #fff`;
    this.rule.style.cssText = 'display:none';
    this.text.style.cssText = `position:absolute;left:${t.left}px;top:${t.top}px;width:${t.width}px;font-size:${t.size}px;line-height:${t.lineHeight}px;font-weight:${t.weight};color:${t.color};white-space:pre`;
    this.marker.style.cssText = `position:absolute;left:${m.left}px;top:${m.top}px;font-size:${m.size}px;line-height:1;color:${m.color}`;
  }

  get visibleText(): string {
    return this.shown;
  }

  dispose(): void {
    this.ro.disconnect();
    this.el.remove();
  }
}
