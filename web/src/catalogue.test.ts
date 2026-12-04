import { afterEach, expect, it } from 'vitest';
import { catalogueCards, detailCopy } from './catalogue.ts';
import { setLocale } from './i18n.ts';

afterEach(() => setLocale('es'));

it('filters playable cards by role and shows the shared back only in All', () => {
  expect(catalogueCards('all')).toEqual([0, 1, 2, 3, 4, 5, 6, 'back']);
  expect(catalogueCards('trails')).toEqual([0, 1, 2]);
  expect(catalogueCards('support')).toEqual([3, 4, 5, 6]);
});

it.each(['es', 'en'] as const)('describes all deck entries in %s', language => {
  setLocale(language);
  const cards = [0, 1, 2, 3, 4, 5, 6].map(id => detailCopy(id));
  expect(cards.map(card => card.frequency)).toEqual([10, 34, 26, 21, 3, 3, 3].map(weight =>
    language === 'es' ? `${weight} % al sacar la primera carta si pueden salir las siete` : `${weight}% on the first draw if all seven cards can appear`));
  expect(cards.map(card => Boolean(card.notInitial))).toEqual([false, false, false, false, true, true, true]);
  expect(cards.map(card => card.risk.match(/\d+/)?.[0])).toEqual(['17', '33', '50', undefined, undefined, undefined, undefined]);
  expect(cards.map(card => card.cost)).toEqual((language === 'es' ?
    ['+1 turno', '+1 turno', '+1 turno', '+1 turno', '0 turnos', '−1 turno', '+1 turno'] :
    ['+1 turn', '+1 turn', '+1 turn', '+1 turn', '0 turns', '−1 turn', '+1 turn']));
  for (const id of [0, 1]) expect(cards[id].detail).toMatch(language === 'es' ? /te quedas/ : /stay where you are/);
  expect(cards[3].detail).toMatch(language === 'es' ? /cerca de una hora/ : /about an hour/);
  expect(cards[2].detail).toMatch(language === 'es' ? /bajas un paso/ : /go back one step/);
  expect(cards[4].detail).toMatch(language === 'es' ? /Solo protege un sendero/ : /protects only one trail/);
  expect(cards[5].detail).toMatch(language === 'es' ? /una vez por subida/ : /once per climb/);
  expect(cards[6].detail).toMatch(language === 'es' ? /Acampar y los derrumbes gastan carga/ : /Camping and landslides use a charge/);
  expect(detailCopy('back')).toMatchObject({ frequency: '', risk: '', notInitial: '' });
});

it('explains the active hand modifiers without changing the frequency', () => {
  const card = detailCopy(2, true, 2);
  expect(card.gain).toBe('Botas: +4 pasos');
  expect(card.risk).toBe('Riesgo de derrumbe 0\u00a0% (Guía)');
  expect(card.frequency).toContain('26 %');
});
