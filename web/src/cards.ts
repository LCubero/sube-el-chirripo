import type { Turn } from './bindings/src/index.js';
import { camps, locale, t, trails } from './i18n.ts';

export const startingHand: [number, number] = [0, 1];
export const dealtCards = (hand: readonly number[]) => [...hand, 3];
export const isPlayable = (hand: readonly number[], card: number) => card === 3 || hand.includes(card);
export function averageTurns(turns: bigint, flags: number) {
  if (!flags) return t('empty');
  const divisor = BigInt(flags);
  const tenths = (turns * 20n + divisor) / (2n * divisor);
  const whole = new Intl.NumberFormat(locale).format(tenths / 10n);
  return tenths % 10n ? whole + (locale === 'es' ? ',' : '.') + tenths % 10n : whole;
}

export function describeTurn(turn: Turn) {
  if (turn.rested) return t('rested');
  if (turn.summit) return t('roll', turn.roll, t('summit', turn.turns, turn.flags, turn.best));
  const name = camps[turn.camp].name;
  const gain = turn.camp - turn.camp_before;
  const event = turn.landslide
    ? (gain < 0 ? t('slideDown', name) : t('slideStay', t(trails[turn.card].name), name))
    : (gain === 1 ? t('climbOne', name) : t('climbMany', gain, name));
  return t('roll', turn.roll, event);
}

