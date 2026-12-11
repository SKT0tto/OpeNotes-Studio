/**
 * HUD of the original: one round menu button at the top right (Auto / Log / Skip / Hide UI live inside it) and the
 * rotating auto-play mark at the bottom right; plus the place-name banner shown over establishing shots
 * (STYLE_REFERENCE 7.2, 7.3). Sizes are shares of the stage height; the banner is a pure function of the
 * RenderState, so seeking into it shows the right frame. With the "gbp" dialogue theme the menu button is the Girls Band
 * Party one instead: a light-blue "菜单 ▶" tab flush with the top-right edge.
 */
import type { RenderState, UiStyle } from '@shared/timeline/types';
import { autoSpin, bannerGeometry, GBP_PINK, gbpMenuGeometry, hudGeometry, hudVisibility, isBlackout, OVERLAY_FONT } from '@shared/style/overlayLayout';

export interface HudActions {
  /** Toggle automatic line advance; returns the new state. */
  toggleAuto(): boolean;
  /** Jump to the start of the next scene. */
  skip(): void;
  /** Lines shown so far. */
  log(): Array<{ name: string; text: string }>;
}

const FONT = OVERLAY_FONT;

const AUTO_SVG =
  '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 0 0-13.7-5.6"/><path d="M5.5 3.2v3.6h3.6"/><path d="M4 12a8 8 0 0 0 13.7 5.6"/><path d="M18.5 20.8v-3.6h-3.6"/></svg>';

export class HudLayer {
  readonly el = document.createElement('div');
  private readonly menu = document.createElement('button');
  private readonly pop = document.createElement('div');
  private readonly auto = document.createElement('div');
  private readonly banner = document.createElement('div');
  private readonly bannerText = document.createElement('span');
  private readonly logPanel = document.createElement('div');
  private readonly ro: ResizeObserver;
  private ui: UiStyle | null = null;
  private autoOn = true;
  private uiHidden = false;
  /** Dialogue area / black screen state that decides which buttons show; a change triggers a relayout. */
  private dialogShown = false;
  private blackout = false;
  private spin = 0;
  /** Which menu button markup is in place ('round' bars or the 'gbp' tab label). */
  private menuLook: 'round' | 'gbp' = 'round';

  constructor(
    private readonly host: HTMLElement,
    private readonly actions: HudActions,
  ) {
    this.el.dataset.testid = 'hud';
    Object.assign(this.el.style, { position: 'absolute', inset: '0', pointerEvents: 'none', overflow: 'hidden', fontFamily: FONT });
    this.menu.dataset.testid = 'hud-menu';
    this.menu.setAttribute('aria-label', '菜单');
    this.menu.innerHTML = '<span></span><span></span><span></span>';
    this.pop.dataset.testid = 'hud-menu-pop';
    this.auto.dataset.testid = 'hud-auto';
    this.auto.innerHTML = AUTO_SVG;
    this.banner.dataset.testid = 'location-banner';
    this.banner.append(this.bannerText);
    this.logPanel.dataset.testid = 'hud-log';
    this.el.append(this.banner, this.auto, this.menu, this.pop, this.logPanel);
    host.appendChild(this.el);

    const stop = (e: Event) => e.stopPropagation();
    for (const n of [this.menu, this.pop, this.logPanel]) {
      n.addEventListener('click', stop);
      n.addEventListener('pointerdown', stop);
    }
    this.menu.addEventListener('click', () => {
      this.pop.style.display = this.pop.style.display === 'none' ? 'flex' : 'none';
      this.fillPop();
      this.relayout();
    });
    this.ro = new ResizeObserver(() => this.relayout());
    this.ro.observe(host);
    this.pop.style.display = 'none';
    this.logPanel.style.display = 'none';
  }

  private item(label: string, testid: string, fn: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.textContent = label;
    b.dataset.testid = testid;
    b.addEventListener('click', () => {
      fn();
      this.fillPop();
    });
    return b;
  }

  private fillPop(): void {
    this.pop.replaceChildren(
      this.item(`自动播放：${this.autoOn ? '开' : '关'}`, 'hud-auto-toggle', () => (this.autoOn = this.actions.toggleAuto())),
      this.item('日志', 'hud-log-open', () => this.showLog()),
      this.item('跳过本场景', 'hud-skip', () => this.actions.skip()),
      this.item('隐藏界面', 'hud-hide-ui', () => {
        this.uiHidden = true;
        this.pop.style.display = 'none';
        this.relayout();
      }),
    );
  }

  private showLog(): void {
    const lines = this.actions.log();
    this.logPanel.replaceChildren(
      ...lines.map((l) => {
        const row = document.createElement('div');
        row.textContent = `${l.name ? `${l.name}：` : ''}${l.text}`;
        return row;
      }),
    );
    this.logPanel.style.display = 'block';
    this.pop.style.display = 'none';
    const close = () => {
      this.logPanel.style.display = 'none';
      window.removeEventListener('click', close, true);
    };
    setTimeout(() => window.addEventListener('click', close, true), 0);
    this.relayout();
  }

  /** Clicking the stage brings back a hidden interface. */
  get hidden(): boolean {
    return this.uiHidden;
  }
  restore(): void {
    if (this.uiHidden) {
      this.uiHidden = false;
      this.relayout();
    }
  }

  setAuto(on: boolean): void {
    this.autoOn = on;
    this.relayout();
  }

  update(state: RenderState): void {
    const dialogShown = state.subtitle !== null;
    const blackout = isBlackout(state);
    const changed = this.ui !== state.ui || this.dialogShown !== dialogShown || this.blackout !== blackout;
    this.ui = state.ui;
    this.dialogShown = dialogShown;
    this.blackout = blackout;
    if (changed) this.relayout();
    // The auto-play mark turns with the project clock: pausing stops it and seeking is consistent, at any refresh rate.
    if (this.autoOn) {
      this.spin = autoSpin(state.t, state.ui.hud);
      this.auto.style.transform = `rotate(${this.spin}deg)`;
    }
    const loc = state.location;
    const l = state.ui.location;
    const H = this.host.clientHeight;
    if (!loc || H === 0 || state.ui.hud.hideUi || this.uiHidden) {
      this.banner.style.display = 'none';
      return;
    }
    const g = bannerGeometry(loc, l, this.host.clientWidth, H);
    this.bannerText.textContent = loc.text;
    this.banner.style.cssText = `position:absolute;display:flex;align-items:center;justify-content:center;left:50%;top:${g.top}px;height:${g.height}px;width:${g.width}px;transform:translateX(calc(-50% + ${g.dx}px));opacity:${g.opacity};background:linear-gradient(to right,rgba(${g.rgb},0) 0%,rgba(${g.rgb},${g.alpha}) ${g.solidPct}%,rgba(${g.rgb},${g.alpha}) ${100 - g.solidPct}%,rgba(${g.rgb},0) 100%)`;
    this.bannerText.style.cssText = `color:${g.text.color};font-size:${g.text.size}px;line-height:1;font-weight:500;letter-spacing:.06em;-webkit-text-stroke:${g.text.stroke}px ${g.text.strokeColor};paint-order:stroke fill;text-shadow:0 ${g.shadow.dy}px ${g.shadow.blur}px ${g.shadow.color}`;
  }

  private relayout(): void {
    const ui = this.ui;
    const H = this.host.clientHeight;
    if (!ui || H === 0) return;
    const h = ui.hud;
    const W = this.host.clientWidth;
    const hide = h.hideUi || this.uiHidden;
    const geo = hudGeometry(h, W, H);
    const vis = hudVisibility(h, this.dialogShown, this.blackout, this.uiHidden);
    const d = geo.menu.d;
    const gbp = ui.dialog.theme === 'gbp';
    const look = gbp ? 'gbp' : 'round';
    const tab = gbpMenuGeometry(W, H);
    if (look !== this.menuLook) {
      this.menuLook = look;
      this.menu.innerHTML = gbp ? `<span>${tab.label.text}</span><span>${tab.arrow.text}</span>` : '<span></span><span></span><span></span>';
    }
    // pop-up menu / log panel: white with dark text under the gbp tab, dark purple otherwise
    const panel = gbp ? `background:rgba(255,255,255,.95);border:2px solid ${GBP_PINK}` : `background:rgba(26,16,48,.92);border:1px solid ${h.menuRing}`;
    if (gbp) {
      const stops = tab.stops.map(([at, c]) => `${c} ${at * 100}%`).join(',');
      this.menu.style.cssText = `position:absolute;pointer-events:auto;display:${vis.menu ? 'flex' : 'none'};align-items:center;justify-content:center;gap:${tab.gap}px;left:${tab.left}px;width:${tab.width}px;top:${tab.top}px;height:${tab.height}px;box-sizing:border-box;padding:0 ${tab.ox}px 0 0;cursor:pointer;color:${tab.color};font-family:${FONT};font-size:${tab.label.size}px;font-weight:${tab.weight};background:linear-gradient(to bottom,${stops});border:${tab.border}px solid #fff;border-radius:${tab.radius}px 0 0 ${tab.radius}px;box-shadow:0 ${tab.shadow.dy}px ${tab.shadow.blur}px ${tab.shadow.color}`;
      const [label, arrow] = Array.from(this.menu.children) as HTMLElement[];
      label!.style.cssText = `display:block;letter-spacing:${tab.label.letterSpacing}px`;
      arrow!.style.cssText = `display:block;font-size:${tab.arrow.size}px`;
    } else {
      this.menu.style.cssText = `position:absolute;pointer-events:auto;display:${vis.menu ? 'flex' : 'none'};flex-direction:column;align-items:center;justify-content:center;gap:${geo.menu.gap}px;width:${d}px;height:${d}px;left:${geo.menu.cx - d / 2}px;top:${geo.menu.cy - d / 2}px;border-radius:50%;padding:0;cursor:pointer;background:linear-gradient(to bottom,${h.menuColorTop},${h.menuColorBottom});border:${geo.menu.border}px solid ${h.menuRing}`;
      for (const bar of Array.from(this.menu.children) as HTMLElement[]) bar.style.cssText = `display:block;width:${geo.menu.barW}px;height:${geo.menu.barH}px;border-radius:2px;background:#fff`;
    }
    this.pop.style.cssText = `position:absolute;pointer-events:auto;display:${this.pop.style.display === 'none' || hide ? 'none' : 'flex'};flex-direction:column;gap:2px;${gbp ? `right:${tab.ox + 0.012 * H}px;top:${(156 / 1080) * H}px` : `left:${W - h.menuRight * H - d / 2 - 2.2 * d}px;top:${(h.menuTop + h.menuDiameter / 2 + 0.01) * H}px`};width:${3.2 * d}px;padding:${0.006 * H}px;border-radius:${0.012 * H}px;${panel}`;
    for (const b of Array.from(this.pop.children) as HTMLElement[]) b.style.cssText = `all:unset;cursor:pointer;color:${gbp ? tab.color : '#fff'};font-size:${0.026 * H}px;padding:${0.008 * H}px ${0.012 * H}px;border-radius:4px;font-family:${FONT}`;
    const ad = geo.auto.d;
    this.auto.style.cssText = `position:absolute;display:${vis.auto ? 'block' : 'none'};width:${ad}px;height:${ad}px;left:${geo.auto.cx - ad / 2}px;top:${geo.auto.cy - ad / 2}px;opacity:${h.autoAlpha * (this.autoOn ? 1 : 0.45)};transform:rotate(${this.spin}deg)`;
    this.logPanel.style.cssText = `position:absolute;pointer-events:auto;display:${this.logPanel.style.display === 'none' || hide ? 'none' : 'block'};left:${0.4 * H}px;right:${0.4 * H}px;top:${0.1 * H}px;bottom:${0.2 * H}px;overflow:auto;padding:${0.02 * H}px;border-radius:${0.015 * H}px;${gbp ? `background:rgba(255,255,255,.94);color:#4E4E4C;border:2px solid ${GBP_PINK}` : 'background:rgba(26,16,48,.9);color:#fff'};font-size:${0.028 * H}px;line-height:1.6`;
  }

  dispose(): void {
    this.ro.disconnect();
    this.el.remove();
  }
}
