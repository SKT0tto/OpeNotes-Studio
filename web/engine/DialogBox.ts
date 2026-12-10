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
import type { SubtitleRender, UiStyle } from '@shared/timeline/types';

export interface Speaker {
  name: string;
  /** CSS colour of the name plate (plate theme only). */
  color: string;
}

const FONT = '"Noto Sans SC","Source Han Sans SC","HarmonyOS Sans SC","Microsoft YaHei UI","Microsoft YaHei","PingFang SC",sans-serif';

const hexRgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
};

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

  /** Names shown for a beat: "A & B" for co-speakers, "<name>的声音" for off-screen voices. */
  private nameOf(sub: SubtitleRender, d: UiStyle['dialog']): { text: string; color: string } | null {
    if (sub.kind !== 'dialogue') return null;
    const main = this.speakerOf(sub.speakerId);
    if (!main) return null;
    const all = [main, ...sub.coSpeakers.map((id) => this.speakerOf(id)).filter((x): x is Speaker => !!x)];
    let text = all.map((s) => s.name).join(d.multiSeparator);
    if (sub.variant === 'offscreen') text = d.offscreenNameTemplate.replace('{name}', text);
    return { text, color: main.color };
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
    // the memory glow fades the purple gradient; the opaque text window of the gbp theme stays as it is
    this.grad.style.opacity = d.theme === 'gbp' ? '1' : String(1 - (1 - ui.fx.glowDialogAlpha) * Math.min(1, Math.max(0, glow)));
  }

  /** Position everything from the style values (shares of the stage height) and the host's current size. */
  private relayout(): void {
    const d = this.ui;
    const H = this.host.clientHeight;
    if (!d || H === 0 || this.el.style.display === 'none') return;
    this.laidOutH = H;
    const px = (v: number) => `${v * H}px`;
    // Wider than 16:9: the text column keeps its place relative to the 16:9 centre area instead of hugging the left edge.
    const ox = Math.max(0, (this.host.clientWidth - (H * 16) / 9) / 2);
    const pxl = (v: number) => `${v * H + ox}px`;
    const shadow = `0 ${Math.max(1, H / 1080)}px ${Math.max(2, (2 * H) / 1080)}px rgba(0,0,0,${d.shadowAlpha})`;
    if (d.theme === 'plate') {
      this.layoutPlate(px, shadow);
      return;
    }
    if (d.theme === 'gbp') {
      this.layoutGbp(d, H, ox);
      return;
    }
    const rgb = hexRgb(d.color);
    // an expanded line of 4+ rows moves the whole area (gradient, name, rule, text) up; the gradient keeps its fade length and just starts higher
    const up = this.shiftUp * d.lineHeight;
    const gy0 = d.gradientY0 - up;
    const full = ((d.gradientY1 - d.gradientY0) / (1 - gy0)) * 100;
    this.marker.style.cssText = 'display:none';
    this.grad.style.cssText = `position:absolute;left:0;right:0;top:${px(gy0)};bottom:0;background:linear-gradient(to bottom,rgba(${rgb},0) 0%,rgba(${rgb},${d.maxAlpha}) ${full}%,rgba(${rgb},${d.maxAlpha}) 100%)`;
    this.name.style.cssText = `position:absolute;display:${this.hasName ? 'block' : 'none'};left:${pxl(d.nameLeft)};top:0;font-size:${px(d.nameSize)};line-height:${px(d.nameSize)};font-weight:${d.nameWeight};color:${d.nameColor};white-space:nowrap;text-shadow:${shadow}`;
    this.rule.style.cssText = `position:absolute;display:${this.hasName ? 'block' : 'none'};left:${pxl(d.ruleLeft)};top:${px(d.ruleY - up)};width:${px(d.ruleLength)};height:${Math.max(1, d.ruleThickness * H)}px;background:linear-gradient(to right,${d.ruleColor} 0%,${d.ruleColor} 55%,rgba(${hexRgb(d.ruleColor)},0) 100%)`;
    this.text.style.cssText = `position:absolute;left:${pxl(d.textLeft)};top:${px(d.textTop - up)};width:${px(d.textWidth)};font-size:${px(d.textSize)};line-height:${px(d.lineHeight)};font-weight:${d.textWeight};color:#fff;white-space:pre;text-shadow:${shadow}`;
    // Exact baseline: measure where the zero-size inline box of the name sits, then shift the name onto the style's baseline y.
    if (this.hasName) {
      const off = this.baseline.getBoundingClientRect().bottom - this.name.getBoundingClientRect().top;
      this.name.style.top = `${(d.nameBaseline - up) * H - off}px`;
    }
  }

  private layoutPlate(px: (v: number) => string, shadow: string): void {
    this.grad.style.cssText = `position:absolute;left:6%;right:6%;bottom:5%;height:${px(0.2)};border-radius:${px(0.013)};background:linear-gradient(180deg,rgba(34,40,62,.82),rgba(20,24,40,.9));border:1.5px solid rgba(255,255,255,.55);box-shadow:0 6px 24px rgba(0,0,0,.45)`;
    this.name.style.cssText = `position:absolute;display:${this.hasName ? 'block' : 'none'};left:9%;bottom:${px(0.23)};padding:.2em 1.4em;border-radius:999px 999px 999px 4px;background:${this.plateColor};color:#fff;font-weight:700;font-size:${px(0.03)};letter-spacing:.08em;border:2px solid rgba(255,255,255,.85);text-shadow:${shadow}`;
    this.rule.style.cssText = 'display:none';
    this.text.style.cssText = `position:absolute;left:10%;right:10%;bottom:${px(0.07)};font-size:${px(0.034)};line-height:1.6;letter-spacing:.04em;color:#fff;white-space:pre-wrap;text-shadow:${shadow}`;
    this.marker.style.cssText = `position:absolute;right:8%;bottom:${px(0.075)};font-size:${px(0.026)};color:#fff`;
  }

  /**
   * Girls Band Party story screen (measured on a 1920x1080 capture): a white, slightly see-through text window
   * (x 196-1724, y 828-1047) with a pink name tab over its top-left corner (y 778-848) and dark grey text. Text
   * position, size and width come from the style (the "gbp" preset), so the shared line layout still decides the rows;
   * an expanded 4+ row line grows the window upwards.
   */
  private layoutGbp(d: UiStyle['dialog'], H: number, ox: number): void {
    const u = (v: number) => (v / 1080) * H;
    const up = this.shiftUp * d.lineHeight * H;
    const left = ox + u(196);
    const width = u(1528);
    const top = u(828) - up;
    const line = Math.max(1, u(2));
    this.grad.style.cssText = `position:absolute;left:${left}px;width:${width}px;top:${top}px;height:${u(1047) - top}px;box-sizing:border-box;border-radius:${u(18)}px;background:rgba(255,255,255,.88);border:${line}px solid rgba(255,255,255,.95);box-shadow:0 ${u(3)}px ${u(10)}px rgba(0,0,0,.18)`;
    // the tab: pink, rounded on the left, two white slanted stripes at its right end
    const stripes = 'linear-gradient(110deg,transparent calc(100% - 3.1em),rgba(255,255,255,.85) calc(100% - 3.1em),rgba(255,255,255,.85) calc(100% - 2.75em),transparent calc(100% - 2.75em),transparent calc(100% - 2.35em),rgba(255,255,255,.85) calc(100% - 2.35em),rgba(255,255,255,.85) calc(100% - 2em),transparent calc(100% - 2em))';
    this.name.style.cssText = `position:absolute;display:${this.hasName ? 'block' : 'none'};left:${left}px;top:${u(778) - up}px;height:${u(70)}px;min-width:${u(463)}px;box-sizing:border-box;padding:0 3.6em 0 ${d.nameLeft * H + ox - left}px;font-size:${d.nameSize * H}px;line-height:${u(70)}px;font-weight:500;letter-spacing:.04em;color:#fff;white-space:nowrap;background:${stripes},#FF3B72;border-radius:${u(14)}px ${u(6)}px ${u(6)}px ${u(14)}px;box-shadow:0 0 0 ${line}px #fff`;
    this.rule.style.cssText = 'display:none';
    this.text.style.cssText = `position:absolute;left:${d.textLeft * H + ox}px;top:${d.textTop * H - up}px;width:${d.textWidth * H}px;font-size:${d.textSize * H}px;line-height:${d.lineHeight * H}px;font-weight:${d.textWeight};color:#4E4E4C;white-space:pre`;
    this.marker.style.cssText = `position:absolute;left:${left + width - u(64)}px;top:${u(996)}px;font-size:${u(28)}px;line-height:1;color:#FF3B72`;
  }

  get visibleText(): string {
    return this.shown;
  }

  dispose(): void {
    this.ro.disconnect();
    this.el.remove();
  }
}
