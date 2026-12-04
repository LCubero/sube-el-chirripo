import { expect, it } from 'vitest';
import { cardCopy, cardFace, isPlayable, averageTurns, describeTurn, selectionSummary, turnCues } from './cards.ts';
import type { Turn } from './bindings/src/index.js';
import { setLocale } from './i18n.ts';

it.each([
  [0, 'derrumbe con 1 (17', 'slide on 1 (17'],
  [1, 'derrumbe con 1–2 (33', 'slide on 1–2 (33'],
  [2, 'derrumbe con 1–3: bajas 1 (50', 'slide on 1–3: back 1 (50'],
  [3, 'sin moverte; renueva el reloj', 'no move; resets clock'],
  [4, 'Próximo sendero sin derrumbe', 'Next trail has no landslide'],
  [5, '−1 turno (mín. 0; una vez por subida)', '−1 turn (min. 0; once per climb)'],
  [6, '+1 paso en senderos sin derrumbe (3 cargas)', '+1 step on trails without a slide (3 charges)'],
])('summarizes card %i in both languages', (id, es, en) => {
  try {
    setLocale('es');
    expect(selectionSummary(id)).toContain(es);
    setLocale('en');
    expect(selectionSummary(id)).toContain(en);
  } finally { setLocale('es'); }
});

it('reflects active Guide and Boots independently and together', () => {
  expect(selectionSummary(1, true)).toBe('Normal · +2 pasos · Sin riesgo');
  expect(selectionSummary(1, false, 1)).toContain('+3 pasos · derrumbe con 1–2');
  expect(selectionSummary(1, true, 1)).toBe('Normal · +3 pasos · Sin riesgo');
});

it.each([
  [0, 'Carta de sendero', '1 de 6'], [1, 'Carta de sendero', '2 de 6'],
  [2, 'Carta de sendero', '3 de 6'], [3, 'Carta de apoyo', 'como cualquier jugada'],
  [4, 'Carta de apoyo', 'Solo protege un sendero'], [5, 'Carta de apoyo', 'sin bajar de 0'],
  [6, 'Carta de apoyo', 'Guía y Borrar no gastan cargas'],
] as const)('explains card %i in its detail', (id, type, rule) => {
  const copy = cardCopy(id);
  expect(copy.type).toBe(type);
  expect(copy.detail).toContain(rule);
});

it('keeps live effects separate from the base rules and translates the type', () => {
  setLocale('en');
  try {
    const trail = cardCopy(2, true, 2);
    expect(trail.type).toBe('Trail card');
    expect(trail.detail).toContain('3 chances in 6');
    expect(trail.context).toEqual([
      'Boots are active: move 4 steps forward if there is no landslide.',
      'Guide is active: this trail will not have a landslide.',
    ]);
    expect(cardCopy(6, true, 2)).toMatchObject({ type: 'Support card', context: [] });
  } finally {
    setLocale('es');
  }
});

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
