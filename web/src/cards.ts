import type { Turn } from './bindings/src/index.js';
import { camps, locale, t, trails } from './i18n.ts';

import { campAtStep } from './route.ts';

export const isPlayable = (hand: readonly number[], card: number) => hand.includes(card);
export const isTrail = (id: number) => id < trails.length;
const special = [
  ['restCard', 'restTurn', 'noRisk', 'restEffect', 'rested'],
  ['guideCard', 'freeTurn', 'guideEffect', 'guideDuration', 'guidePlayed'],
  ['eraseCard', 'minusTurn', 'eraseEffect', 'eraseDuration', 'erasePlayed'],
  ['bootsCard', 'restTurn', 'bootsEffect', 'bootsDuration', 'bootsPlayed'],
] as const;

export function riskPercent(id: number) {
  return Math.round(100 / trails[id].denominator);
}

export function cardCopy(id: number, guide = false, bootsRemaining = 0) {
  if (isTrail(id)) {
    const boosted = bootsRemaining > 0;
    const steps = id + 1 + Number(boosted);
    const gain = t(steps === 1 ? 'oneStep' : 'steps', '+' + steps);
    const risk = guide ? t('guidedRisk') : t('riskPercent', riskPercent(id));
    const effect = t(guide ? 'guideShort' : trails[id].descends ? 'downRule' : 'stay');
    const distance = (steps: number) => t(steps === 1 ? 'oneStep' : 'steps', steps);
    const detail = `${t('trailDetailRule', distance(id + 1), ['1', '1–2', '1–3'][id], id + 1)} ${t(trails[id].descends ? 'trailDownDetail' : 'trailStayDetail')}`;
    const context = [boosted ? t('detailBootsBoost', distance(steps)) : '', guide ? t('detailGuideActive') : ''];
    return { name: t(trails[id].name), type: t('trailType'), lines: [gain, risk, effect, t('restTurn')], boosted, protected: guide, detail, context };
  }
  const [name, cost] = special[id - trails.length];
  const effect = (['restShort', 'guideShort', 'eraseShort', 'bootsShort'] as const)[id - trails.length];
  return { name: t(name), type: t('supportType'), context: [], lines: [t('steps', '+0'), t('noRisk'), t(effect), t(cost)], boosted: false, protected: false,
    detail: t((['cardRestDetail', 'cardGuideDetail', 'cardEraseDetail', 'cardBootsDetail'] as const)[id - trails.length]) };
}
export function selectionSummary(id: number, guide = false, bootsRemaining = 0) {
  const { name, lines } = cardCopy(id, guide, bootsRemaining);
  if (!isTrail(id)) return name + ' · ' + t((['summaryRest', 'summaryGuide', 'summaryErase', 'summaryBoots'] as const)[id - trails.length]);
  const risk = guide ? t('noRisk') : t(trails[id].descends ? 'summaryDown' : 'summarySlide', id === 0 ? '1' : '1–' + (id + 1), riskPercent(id));
  return [name, lines[0], risk].join(' · ');
}

export function cardFace(id: number, guide = false, boots = 0) {
  const copy = cardCopy(id, guide, boots);
  return { ...copy, lines: [copy.lines[0], isTrail(id) ? t('faceRisk', guide ? 0 : riskPercent(id)) : copy.lines[1], copy.lines[3]] };
}

export function averageTurns(turns: bigint, flags: number) {
  if (!flags) return t('empty');
  const divisor = BigInt(flags);
  const tenths = (turns * 20n + divisor) / (2n * divisor);
  const whole = new Intl.NumberFormat(locale).format(tenths / 10n);
  return tenths % 10n ? whole + (locale === 'es' ? ',' : '.') + tenths % 10n : whole;
}

export type Cue = 'click' | 'dice' | 'step' | 'slide' | 'rest' | 'bonus' | 'summit' | 'bird' | 'shiny' | 'abandon' | 'error';

/** Sounds for one confirmed play: the result first, then a quetzal sighting. */
export function turnCues(turn: Turn): Cue[] {
  const result: Cue = turn.summit ? 'summit' : turn.landslide ? 'slide' : turn.card === 3 ? 'rest'
    : isTrail(turn.card) ? 'step' : 'bonus';
  return turn.quetzal ? [result, turn.shiny ? 'shiny' : 'bird'] : [result];
}

export function describeTurn(turn: Turn) {
  if (!isTrail(turn.card)) return t(special[turn.card - trails.length][4]);
  if (turn.summit) return t('roll', turn.roll, t('summit', turn.turns, turn.flags, turn.best));
  const name = camps[campAtStep(turn.camp)].name;
  const gain = turn.camp - turn.camp_before;
  const event = turn.landslide
    ? (gain < 0 ? t('slideDown', name) : t('slideStay', t(trails[turn.card].name), name))
    : (gain === 1 ? t('climbOne', name) : t('climbMany', gain, name));
  return t('roll', turn.roll, event);
}

