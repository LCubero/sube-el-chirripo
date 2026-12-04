import { expect, it, vi } from 'vitest';
import { getRankingSightings } from './game.ts';

const { player } = vi.hoisted(() => ({ player: vi.fn() }));
vi.mock('./bindings/src/index.js', () => ({ Client: class { player = player; } }));

it('does not read player records for an empty board', async () => {
  player.mockClear();
  expect(await getRankingSightings([])).toEqual(new Map());
  expect(player).not.toHaveBeenCalled();
});

it('reads at most ten records concurrently and retains successful splits after a failed read', async () => {
  let release!: (record: unknown) => void;
  player.mockImplementation(({ player: address }) => {
    if (address === 'p0') return new Promise(resolve => { release = resolve; });
    if (address === 'p1') return Promise.reject(new Error('unavailable'));
    return Promise.resolve({ result: { quetzals: 0, shinies: 0 } });
  });
  const pending = getRankingSightings(Array.from({ length: 11 }, (_, i) => ({ player: `p${i}` })));
  expect(player).toHaveBeenCalledTimes(10);
  release({ result: { quetzals: 9, shinies: 2 } });
  const splits = await pending;
  expect(splits.get('p0')).toEqual({ normal: 7, shiny: 2 });
  expect(splits.has('p1')).toBe(false);
  expect(splits.get('p2')).toEqual({ normal: 0, shiny: 0 });
  expect(splits.has('p10')).toBe(false);
});
