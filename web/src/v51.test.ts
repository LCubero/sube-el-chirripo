import { afterEach, expect, test } from 'vitest';
import { cardCopy } from './cards.ts';
import { setLocale, t } from './i18n.ts';
import { routeSteps } from './route.ts';

afterEach(() => setLocale('es'));

test('cards name the danger, show active bonuses in the actual values, and end with cost', () => {
  expect([0, 1, 2].map(id => cardCopy(id).lines[1])).toEqual([17, 33, 50].map(n => `Riesgo de derrumbe ${n}\u00a0%`));
  expect([0, 1, 2].map(id => cardCopy(id, true, 1).lines.slice(0, 2))).toEqual([2, 3, 4].map(n => [`+${n} pasos`, 'Riesgo de derrumbe 0\u00a0% (Guía)']));
  expect(cardCopy(3).lines).toEqual(['+0 pasos', 'Sin riesgo', 'Renueva tu tiempo', '+1 turno']);
  expect([4, 5, 6].map(id => cardCopy(id).lines.at(-1))).toEqual(['0 turnos', '−1 turno', '+1 turno']);
  setLocale('en');
  expect(cardCopy(0, true).lines[1]).toBe('Landslide risk 0% (Guide)');
});

test('twelve route dots include the summit and identify precisely the active step', () => {
  expect(routeSteps(7)).toEqual(Array.from({ length: 12 }, (_, i) => ({ step: i + 1, current: i === 6 })));
  expect(routeSteps(12).at(-1)).toEqual({ step: 12, current: true });
  expect(routeSteps(0).some(dot => dot.current)).toBe(false);
});

test('stale hand message explains what happened and asks to choose again in both languages', () => {
  expect(t('staleTurn')).toMatch(/mano cambió.*elige/i);
  setLocale('en');
  expect(t('staleTurn')).toMatch(/hand changed.*choose/i);
});
