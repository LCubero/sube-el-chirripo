import { cardCopy, isTrail } from './cards.ts';
import { t } from './i18n.ts';

export type CardEntry = number | 'back';
export const filters = ['all', 'trails', 'support'] as const;
export type CardFilter = typeof filters[number];
const deckWeights = [10, 34, 26, 21, 3, 3, 3];

export const isRare = (id: number) => id >= 4;

export function catalogueCards(filter: CardFilter): CardEntry[] {
  const ids = deckWeights.map((_, id) => id);
  if (filter === 'all') return [...ids, 'back'];
  return ids.filter(id => isTrail(id) === (filter === 'trails'));
}

export function detailCopy(entry: CardEntry, guide = false, boots = 0) {
  if (entry === 'back') return { name: t('cardBack'), detail: t('cardBackDetail'), gain: '', risk: '', cost: '', frequency: '', notInitial: '' };
  const copy = cardCopy(entry, guide, boots);
  const [gain, risk, , cost] = copy.lines;
  return {
    name: copy.name,
    detail: copy.detail,
    gain: copy.boosted ? t('bootsBoost', gain) : gain,
    risk, cost,
    frequency: t('deckWeight', deckWeights[entry]),
    notInitial: isRare(entry) ? t('notInitial') : '',
  };
}
