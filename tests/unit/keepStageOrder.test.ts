import { describe, expect, it } from 'vitest';
import type { DirectedBeat, SceneDirection } from '../../shared/schema/ai';
import { keepStageOrder } from '../../shared/director/validate';
import type { SlotName } from '../../shared/director/vocab';

type Act = DirectedBeat['actors'][number];
const actor = (castId: string, over: Partial<Act> = {}): Act => ({ castId, motion: null, expression: null, attention: null, enter: false, exit: false, move: null, ...over });
const beat = (actors: Act[]): DirectedBeat => ({ actors } as unknown as DirectedBeat);
const dir = (blocking: Array<[string, SlotName]>, beats: DirectedBeat[]): SceneDirection =>
  ({ blocking: blocking.map(([castId, slot]) => ({ castId, slot, depth: 'mid' })), beats } as unknown as SceneDirection);

describe('keepStageOrder', () => {
  it('two people walking to the middle step in from their own sides instead of swapping', () => {
    // AI answer for "两人走到录音棚中央": the right one to center_left, the left one to center
    const d = dir([['a', 'center_left'], ['b', 'right']], [beat([]), beat([actor('b', { move: 'center_left' }), actor('a', { move: 'center' })])]);
    const w = keepStageOrder(d, () => false);
    const moves = Object.fromEntries(d.beats[1]!.actors.map((a) => [a.castId, a.move]));
    expect(moves).toEqual({ a: null, b: 'center' });
    expect(w.length).toBeGreaterThan(0);
  });

  it('drops a move through someone who stands still, keeps one that stays on its side', () => {
    const d = dir([['a', 'left'], ['b', 'center'], ['c', 'right']], [beat([actor('a', { move: 'center_right' }), actor('c', { move: 'center_right' })])]);
    keepStageOrder(d, () => false);
    const moves = Object.fromEntries(d.beats[0]!.actors.map((a) => [a.castId, a.move]));
    expect(moves).toEqual({ a: null, c: 'center_right' });
  });

  it('ignores people who have not entered yet and leaves fixed beats alone', () => {
    const d = dir([['a', 'left'], ['b', 'right']], [beat([actor('a', { move: 'far_right' })]), beat([actor('b', { enter: true })])]);
    keepStageOrder(d, () => false);
    expect(d.beats[0]!.actors[0]!.move).toBe('far_right');
    const e = dir([['a', 'left'], ['b', 'right']], [beat([actor('a', { move: 'far_right' })])]);
    keepStageOrder(e, () => true);
    expect(e.beats[0]!.actors[0]!.move).toBe('far_right');
  });
});
