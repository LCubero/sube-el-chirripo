import { expect, it } from 'vitest';
import { cardCopy } from './cards.ts';
import { campAtStep, validateNick } from './route.ts';
import { setLocale } from './i18n.ts';

it('maps all 12 steps to the existing camps', () => {
  expect(Array.from({ length: 13 }, (_, step) => campAtStep(step))).toEqual([0,0,1,1,2,2,3,3,4,4,5,5,6]);
});
it('selects localized copy for every card, including rare costs and effects', () => {
  expect(Array.from({ length: 7 }, (_, id) => cardCopy(id).name)).toEqual(['Seguro', 'Normal', 'Atajo', 'Acampar', 'Guía', 'Borrar', 'Botas']);
  expect(cardCopy(4).lines.slice(2)).toEqual(['Evita el próximo derrumbe', '0 turnos']);
  try {
    setLocale('en');
    expect(cardCopy(5).lines.slice(2)).toEqual(['Remove one turn', '−1 turn']);
    expect(cardCopy(6).lines.slice(2)).toEqual(['+1 step for 3 turns', '+1 turn']);
  } finally { setLocale('es'); }
});
it('trims only ASCII spaces and enforces the contract nick alphabet and length', () => {
  expect(validateNick('   A_ b-   ')).toBe('A_ b-');
  expect(validateNick('a'.repeat(16))).toBe('a'.repeat(16));
  for (const nick of ['  ab  ', 'a'.repeat(17), 'a\tb', 'abc\n', '\u00a0abc', 'Ñandú', 'a.b']) expect(validateNick(nick)).toBeNull();
});
