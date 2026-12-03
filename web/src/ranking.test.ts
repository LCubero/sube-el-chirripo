import { expect, it } from 'vitest';
import { rankingView } from './ranking.ts';

it('distinguishes loading, failure and a confirmed empty table', () => {
  expect(rankingView(undefined, false).status).toBe('boardLoading');
  expect(rankingView(undefined, true).status).toBe('boardFailed');
  expect(rankingView([], false).status).toBe('boardEmpty');
});

it('keeps the chain order and uses the first entry as champion, even after a refresh fails', () => {
  const entries = Array.from({ length: 12 }, (_, i) => ({ id: i }));
  const view = rankingView(entries, true);
  expect(view.rows).toEqual(entries.slice(0, 10));
  expect(view.champion).toBe(entries[0]);
  expect(view.status).toBe('boardFailed');
});
