import { describe, expect, it } from 'vitest';
import { artUrl } from './assets.ts';
import { flagNames, flagUrl } from './flags.ts';
import { setLocale, t } from './i18n.ts';

describe('stored flag styles', () => {
  it.each([
    [0, 'banner-0', 'Costa Rica', 'Costa Rica'],
    [1, 'banner-1', 'Cumbres', 'Summits'],
    [2, 'banner-2', 'Bosque', 'Forest'],
    [3, 'banner-3', 'Árbol dorado', 'Golden tree'],
    [4, 'banner-4', 'Huella', 'Footprint'],
    [5, 'banner-5', 'Estrella', 'Star'],
  ] as const)('maps id %i to %s and both names', (id, art, es, en) => {
    expect(flagUrl(id)).toBe(artUrl(art));
    setLocale('en');
    const english = t(flagNames[id]);
    setLocale('es');
    expect(t(flagNames[id])).toBe(es);
    expect(english).toBe(en);
  });

  it.each([-1, 6, 1.5])('falls back to Costa Rica for unknown id %s', (id) => {
    expect(flagUrl(id)).toBe(artUrl('banner-0'));
  });
});
