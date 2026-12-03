import { expect, it } from 'vitest';
import { dealtCards, isPlayable, averageTurns, describeTurn } from './cards.ts';
import type { Turn } from './bindings/src/index.js';

it('renders only the two dealt cards in order plus Acampar', () => {
  expect(dealtCards([2, 0])).toEqual([2, 0, 3]);
  expect(dealtCards([0, 1])).toEqual([0, 1, 3]);
});
it('rejects an undealt card even if requested through the controls', () => {
  expect(isPlayable([2, 0], 1)).toBe(false);
  expect(isPlayable([2, 0], 3)).toBe(true);
});
it('averages all turns over summits and shows a dash with no summit', () => {
  expect(averageTurns(29n, 3)).toBe('9,7');
  expect(averageTurns(29n, 0)).toBe('—');
});
it('describes Acampar without displaying a zero die roll', () => {
  const rest: Turn = { best: 0, camp: 2, camp_before: 2, card: 3, expires_ledger: 800, flags: 0,
    hand: [0, 2], landslide: false, quetzal: false, quetzals: 0, rested: true, roll: 0, summit: false, turns: 3 };
  expect(describeTurn(rest)).toBe('Campamento listo · Tiempo renovado');
});
