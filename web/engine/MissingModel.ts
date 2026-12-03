/**
 * Stand-in for a model that cannot be loaded on this machine (a Cubism 2 model without the user's live2d.min.js): the slot keeps
 * its place on stage as a labelled outline, while every other actor, the background and the timeline work as usual.
 */
import { Container, Graphics, Text } from 'pixi.js';
import { STAND_BODY as BODY, STAND_HEAD as HEAD } from './missingCalibration';

export class MissingFigure extends Container {
  constructor(name: string, note: string) {
    super();
    const g = new Graphics();
    const cx = HEAD.x + HEAD.w / 2;
    g.roundRect(BODY.x, HEAD.y + HEAD.h + 30, BODY.w, BODY.y + BODY.h - (HEAD.y + HEAD.h + 30), 60).fill({ color: 0x1b1f2a, alpha: 0.55 }).stroke({ width: 10, color: 0xc8cfdd, alpha: 0.85 });
    g.ellipse(cx, HEAD.y + HEAD.h / 2, HEAD.w / 2, HEAD.h / 2).fill({ color: 0x1b1f2a, alpha: 0.55 }).stroke({ width: 10, color: 0xc8cfdd, alpha: 0.85 });
    const label = new Text({ text: name, style: { fontFamily: 'sans-serif', fontSize: 84, fontWeight: '700', fill: 0xffffff, align: 'center' } });
    label.anchor.set(0.5, 0);
    label.position.set(cx, HEAD.y + HEAD.h + 70);
    const sub = new Text({ text: note, style: { fontFamily: 'sans-serif', fontSize: 46, fill: 0xffd27a, align: 'center', wordWrap: true, wordWrapWidth: BODY.w - 40, breakWords: true } });
    sub.anchor.set(0.5, 0);
    sub.position.set(cx, HEAD.y + HEAD.h + 180);
    this.addChild(g, label, sub);
  }
}
