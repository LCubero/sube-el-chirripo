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
    expect(es.fact).toContain('2 km');
    expect(en.fact).toContain('2 km');
    expect(es.fact).not.toBe(en.fact);
  });
});
