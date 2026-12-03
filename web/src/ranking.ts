export function rankingView<T>(entries: readonly T[] | undefined, failed: boolean) {
  const rows = entries?.slice(0, 10) ?? [];
  const status: 'boardFailed' | 'boardLoading' | 'boardEmpty' | undefined = failed ? 'boardFailed' : !entries ? 'boardLoading' : !rows.length ? 'boardEmpty' : undefined;
  return { rows, champion: rows[0], status };
}
