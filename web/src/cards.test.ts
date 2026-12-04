import { expect, it } from 'vitest';
import { cardFace, isPlayable, averageTurns, describeTurn, turnCues } from './cards.ts';
import type { Turn } from './bindings/src/index.js';

it('keeps compact card rows truthful with and without active effects', () => {
  expect(cardFace(0, true, 2).lines).toEqual(['+2 pasos', 'Riesgo 0\u00a0%', '+1 turno']);
  expect(cardFace(3, true, 2).lines).toEqual(['+0 pasos', 'Sin riesgo', '+1 turno']);
  expect(cardFace(0).lines).toEqual(['+1 paso', 'Riesgo 17\u00a0%', '+1 turno']);
});

it('allows any dealt card but rejects undealt cards, including Acampar', () => {
  expect(isPlayable([2, 0, 6], 1)).toBe(false);
  expect(isPlayable([2, 0, 6], 3)).toBe(false);
  expect(isPlayable([2, 0, 6], 6)).toBe(true);
});
it('averages all turns over summits and shows a dash with no summit', () => {
  expect(averageTurns(29n, 3)).toBe('9,7');
  expect(averageTurns(29n, 0)).toBe('—');
});
it('describes Acampar without displaying a zero die roll', () => {
  const rest: Turn = { best: 0, camp: 2, camp_before: 2, card: 3, expires_ledger: 800, flags: 0,
    hand: [0, 2, 3], landslide: false, quetzal: false, shiny: false, quetzals: 0, rested: true, roll: 0, summit: false, turns: 3 };
  expect(describeTurn(rest)).toBe('Campamento listo · Tiempo renovado');
});
it('gives every confirmed play its own sound cue', () => {
  const base: Turn = { best: 0, camp: 2, camp_before: 2, card: 3, expires_ledger: 800, flags: 0,
    hand: [0, 2, 3], landslide: false, quetzal: false, shiny: false, quetzals: 0, rested: true, roll: 0, summit: false, turns: 3 };
  expect(turnCues(base)).toEqual(['rest']);
  expect(turnCues({ ...base, card: 1, rested: false, roll: 5, camp: 4 })).toEqual(['step']);
  expect(turnCues({ ...base, card: 2, rested: false, roll: 2, camp: 1, landslide: true })).toEqual(['slide']);
  expect(turnCues({ ...base, card: 0, rested: false, roll: 1, landslide: true })).toEqual(['slide']);
  expect(turnCues({ ...base, card: 2, rested: false, roll: 6, camp: 12, camp_before: 9, summit: true })).toEqual(['summit']);
  for (const card of [4, 5, 6]) expect(turnCues({ ...base, card, rested: false })).toEqual(['bonus']);
  expect(turnCues({ ...base, card: 0, rested: false, roll: 4, camp: 3, quetzal: true })).toEqual(['step', 'bird']);
  expect(turnCues({ ...base, card: 0, rested: false, roll: 4, camp: 3, quetzal: true, shiny: true })).toEqual(['step', 'shiny']);
});
