import { describe, expect, it } from 'vitest';
import { OURNOTES_STYLE, PRESETS } from '../../shared/style/ournotes';
import { autoSpin, bannerGeometry, dialogGeometry, dialogGradientOpacity, gbpGeometry, gbpMenuGeometry, hudGeometry, hudVisibility, isBlackout, plateText, speakerLabel } from '../../shared/style/overlayLayout';
import type { RenderState, SubtitleRender, UiStyle } from '../../shared/timeline/types';

const d = OURNOTES_STYLE.dialog;
const ui = OURNOTES_STYLE as unknown as UiStyle;

describe('dialogGeometry', () => {
  it('places every part as a share of the height; a 16:9 stage has no side offset', () => {
    const g = dialogGeometry(d, 1920, 1080, 0);
    expect(g.ox).toBe(0);
    expect(g.gradient.top).toBeCloseTo(d.gradientY0 * 1080, 9);
    expect(g.gradient.solidFrom).toBeCloseTo(d.gradientY1 * 1080, 9);
    expect(g.name).toMatchObject({ left: d.nameLeft * 1080, baseline: d.nameBaseline * 1080, size: d.nameSize * 1080 });
    expect(g.text).toMatchObject({ left: d.textLeft * 1080, top: d.textTop * 1080, lineHeight: d.lineHeight * 1080 });
    expect(g.rule.height).toBeGreaterThanOrEqual(1);
  });

  it('keeps the text column on the 16:9 centre area of a wide stage and scales with the height', () => {
    const wide = dialogGeometry(d, 2334, 1080, 0);
    expect(wide.ox).toBeCloseTo((2334 - 1920) / 2, 9);
    expect(wide.text.left).toBeCloseTo(d.textLeft * 1080 + wide.ox, 9);
    const small = dialogGeometry(d, 1280, 720, 0);
    expect(small.text.top / 720).toBeCloseTo(dialogGeometry(d, 1920, 1080, 0).text.top / 1080, 12);
  });

  it('moves the whole area up by whole rows for an expanded line', () => {
    const a = dialogGeometry(d, 1920, 1080, 0);
    const b = dialogGeometry(d, 1920, 1080, 2);
    const row = 2 * d.lineHeight * 1080;
    expect(a.text.top - b.text.top).toBeCloseTo(row, 9);
    expect(a.name.baseline - b.name.baseline).toBeCloseTo(row, 9);
    expect(a.gradient.top - b.gradient.top).toBeCloseTo(row, 9);
  });

  it('fades the gradient towards glowDialogAlpha under the memory glow', () => {
    expect(dialogGradientOpacity(ui, 0)).toBe(1);
    expect(dialogGradientOpacity(ui, 1)).toBeCloseTo(ui.fx.glowDialogAlpha, 12);
    expect(dialogGradientOpacity(ui, 5)).toBeCloseTo(ui.fx.glowDialogAlpha, 12);
  });
});

describe('Girls Band Party theme', () => {
  const style = PRESETS.gbp!.values as unknown as UiStyle;
  const g = (W: number, H: number, up = 0) => gbpGeometry(style.dialog, W, H, up);

  it('matches the measured 1080p capture', () => {
    const a = g(1920, 1080);
    expect(a.window.left).toBeCloseTo(196, 6);
    expect(a.window.left + a.window.width).toBeCloseTo(1724, 6);
    expect(a.window.top).toBeCloseTo(828, 6);
    expect(a.window.top + a.window.height).toBeCloseTo(1047, 6);
    expect(a.name.top + a.name.height).toBeCloseTo(848, 6);
    // the text column starts under the name and ends inside the window
    expect(a.text.left).toBeCloseTo(a.name.left + a.name.padLeft, 6);
    expect(a.text.left + a.text.width).toBeLessThan(a.window.left + a.window.width);
    const m = gbpMenuGeometry(1920, 1080);
    expect(m.left).toBeCloseTo(1698, 6);
    expect(m.left + m.width - m.border).toBeCloseTo(1920, 6);
  });

  it('keeps to the 16:9 centre area of a wide stage; the menu tab still reaches the edge', () => {
    const ox = (2334 - 1920) / 2;
    expect(g(2334, 1080).window.left).toBeCloseTo(196 + ox, 6);
    const m = gbpMenuGeometry(2334, 1080);
    expect(m.left).toBeCloseTo(1698 + ox, 6);
    expect(m.left + m.width - m.border).toBeCloseTo(2334, 6);
  });

  it('grows the window upwards for an expanded line and does not fade it under the memory glow', () => {
    const a = g(1920, 1080);
    const b = g(1920, 1080, 2);
    const rows = 2 * style.dialog.lineHeight * 1080;
    expect(a.window.top - b.window.top).toBeCloseTo(rows, 6);
    expect(b.window.top + b.window.height).toBeCloseTo(1047, 6);
    expect(a.name.top - b.name.top).toBeCloseTo(rows, 6);
    expect(a.text.top - b.text.top).toBeCloseTo(rows, 6);
    expect(dialogGradientOpacity(style, 1)).toBe(1);
  });
});

describe('speaker names and plate text', () => {
  const sub = (over: Partial<SubtitleRender>): SubtitleRender => ({ beatId: 'b', kind: 'dialogue', speakerId: 'a', coSpeakers: [], text: '你好', visibleChars: 2, totalChars: 2, variant: 'normal', ...over }) as SubtitleRender;
  const who = (id: string | null) => (id === 'a' ? { name: '灯', color: '#f00' } : id === 'b' ? { name: '爱音', color: '#0f0' } : null);
  it('joins co-speakers and wraps off-screen voices', () => {
    expect(speakerLabel(sub({ coSpeakers: ['b'] }), d, who)!.text).toBe(`灯${d.multiSeparator}爱音`);
    expect(speakerLabel(sub({ variant: 'offscreen' }), d, who)!.text).toBe(d.offscreenNameTemplate.replace('{name}', '灯'));
    expect(speakerLabel(sub({ kind: 'narration' }), d, who)).toBeNull();
    expect(speakerLabel(sub({ speakerId: 'zz' }), d, who)).toBeNull();
  });
  it('brackets a monologue in the plate theme', () => {
    const m = { ...d, monologueBrackets: true };
    expect(plateText(sub({ variant: 'monologue', visibleChars: 1 }), m, 1)).toBe('（你');
    expect(plateText(sub({ variant: 'monologue' }), m, 2)).toBe('（你好）');
    expect(plateText(sub({}), m, 1)).toBe('你');
  });
});

describe('banner and HUD', () => {
  const l = OURNOTES_STYLE.location;
  it('slides the banner in, holds it and slides it out', () => {
    const inMid = bannerGeometry({ text: 'x', phase: 'in', progress: 0.5 } as never, l, 1920, 1080);
    expect(inMid.opacity).toBeCloseTo(0.75, 12);
    expect(inMid.dx).toBeCloseTo(0.25 * l.slideDistance * 1080, 9);
    const hold = bannerGeometry({ text: 'x', phase: 'hold', progress: 0.3 } as never, l, 1920, 1080);
    expect([hold.opacity, hold.dx, hold.centerX]).toEqual([1, 0, 960]);
    const out = bannerGeometry({ text: 'x', phase: 'out', progress: 0.5 } as never, l, 1920, 1080);
    expect(out.opacity).toBe(0.5);
    expect(out.dx).toBeCloseTo(-0.5 * l.slideDistance * 1080, 9);
  });

  it('places the HUD marks from the right edge and hides them as the player does', () => {
    const h = OURNOTES_STYLE.hud;
    const g = hudGeometry(h, 1920, 1080);
    expect(g.menu.cx).toBeCloseTo(1920 - h.menuRight * 1080, 9);
    expect(g.auto.d).toBeCloseTo(h.autoDiameter * 1080, 9);
    expect(hudVisibility({ ...h, hideUi: true }, true, false)).toEqual({ menu: false, auto: false });
    expect(hudVisibility({ ...h, menuVisible: true, menuHideOnBlack: true }, true, true).menu).toBe(false);
    expect(hudVisibility({ ...h, autoVisible: true, autoFollowsDialog: true }, false, false).auto).toBe(false);
    expect(autoSpin(2, { ...h, autoSpinDegPerSec: 200 })).toBe(40);
  });

  it('knows a black screen', () => {
    const base = { fade: { alpha: 0, color: 'black' }, transition: null } as unknown as Pick<RenderState, 'fade' | 'transition'>;
    expect(isBlackout(base)).toBe(false);
    expect(isBlackout({ ...base, fade: { alpha: 1, color: 'black' } } as never)).toBe(true);
  });
});
