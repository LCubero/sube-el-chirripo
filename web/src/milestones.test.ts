import { describe, expect, it } from 'vitest';
import { routeMilestones } from './milestones.ts';

describe('route milestones', () => {
  it('pairs the seven even steps with the game altitudes', () => {
    expect(routeMilestones(0, 'es').map(({ step, altitude }) => [step, altitude])).toEqual([
      [0, 1350], [2, 2500], [4, 3000], [6, 3300], [8, 3400], [10, 3500], [12, 3821],
    ]);
  });

  it.each([[0, 0], [7, 6], [12, 12]])('marks only the latest place at step %i', (step, place) => {
    expect(routeMilestones(step, 'en').filter(item => item.current).map(item => item.step)).toEqual([place]);
  });

  it('translates facts without changing place names', () => {
    const [es] = routeMilestones(0, 'es');
    const [en] = routeMilestones(0, 'en');
    expect(es.name).toBe(en.name);
    expect(es.fact).toContain('14,5 km');
    expect(en.fact).toContain('14.5 km');
    expect(es.fact).not.toBe(en.fact);
  });
});

describe('sourced route milestones', () => {
  it.each(['es', 'en'] as const)('keeps seven cited places and game altitudes in %s', language => {
    const stops = routeMilestones(5, language);
    expect(stops.map(stop => stop.step)).toEqual([0, 2, 4, 6, 8, 10, 12]);
    expect(stops.filter(stop => stop.current).map(stop => stop.step)).toEqual([4]);
    expect(stops[2]).toMatchObject({ altitude: 3000, chip: '3\u202f200 m' });
    expect(stops[6]).toMatchObject({ altitude: 3821, chip: '3\u202f820 m' });
    expect(stops[1].chip).toBe(language === 'es' ? 'km 7,5' : 'km 7.5');
    expect(stops[4].fact).not.toMatch(/5[,.]5/);
    expect(`${stops[3].fact} ${stops[3].chip}`).not.toMatch(/\b(?:13|14)\b/);
    expect(stops[6].fact).not.toContain('253');
    for (const stop of stops) {
      expect(stop.fact).toBeTruthy();
      expect(stop.sources.length).toBeGreaterThan(0);
      expect(stop.sources.every(source => source.href.startsWith('https://'))).toBe(true);
    }
  });
});
