import { describe, expect, it, vi } from 'vitest';
import { HandSelection } from './selection.ts';

describe('hand selection', () => {
  it('selects only a dealt card and keeps it on refresh of the same hand', () => {
    const hand = new HandSelection();
    hand.update([0, 1, 3], 9n);
    hand.select(1);
    hand.select(2);
    hand.update([0, 1, 3], 9n);
    expect(hand.card).toBe(1);
  });

  it('clears on a new revision even when the same cards are dealt', () => {
    const hand = new HandSelection();
    hand.update([0, 1, 3], 9n);
    hand.select(1);
    hand.update([0, 1, 3], 10n);
    expect(hand.card).toBeUndefined();
    hand.select(1);
    hand.update([0, 1, 4], 10n);
    expect(hand.card).toBeUndefined();
  });

  it('plays only the selected card with its revision and blocks repeats while pending', async () => {
    const hand = new HandSelection();
    const play = vi.fn(async () => {});
    hand.update([0, 1, 3], 9n);
    expect(hand.canPlay(false)).toBe(false);
    await hand.play(false, play);
    hand.select(1);
    expect(hand.canPlay(true)).toBe(false);
    await hand.play(true, play);
    expect(play).not.toHaveBeenCalled();
    const first = hand.play(false, play);
    expect(hand.canPlay(false)).toBe(false);
    await hand.play(false, play);
    await first;
    expect(play).toHaveBeenCalledExactlyOnceWith(1, 9n);
  });
});
