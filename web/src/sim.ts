// Simulated «Probar sin cuenta» mode: the contract's play rules, run locally.
// Mirrors contracts/sube-el-chirripo/src/lib.rs (play, deal_hand, draw_hand) and
// must stay in sync with it; sim.test.ts repeats the contract's rule tests.
// Differences, on purpose: no clock, no storage, no ranking, and the opening hand
// comes from the same random source instead of the player's address hash.
import type { Turn } from './bindings/src/index.js';

/** Returns an integer in 0..max-1. */
export type Draw = (max: number) => number;
export type Hand = [number, number, number];

const CAMP = 3, GUIDE = 4, ERASE = 5, BOOTS = 6;
export const SIM_SUMMIT = 12;
const WEIGHTS = [10, 34, 26, 21, 3, 3, 3];
// Indexed by trail: camp gain, landslide threshold (d6 roll ≤ threshold), camp loss on landslide.
const TRAIL_RULES = [[1, 1, 0], [2, 2, 0], [3, 3, 1]] as const;

export type SimError = 'invalidTrail' | 'staleTurn' | 'cardNotInHand';

export interface SimState {
  camp: number; turns: number; rev: bigint; hand: Hand;
  guide: boolean; erased: boolean; boots: number;
  /** A climb is in progress (the real game marks this with an expiry ledger). */
  active: boolean;
  flags: number; best: number; quetzals: number; shinies: number;
  turnsTotal: bigint; guides: bigint; erases: bigint; bootsUsed: bigint;
  landslides: bigint; rests: bigint; falls: bigint;
}

export const randomDraw: Draw = max => Math.floor(Math.random() * max);

export function drawHand(weights: readonly number[], draw: Draw): Hand {
  const left = [...weights];
  const hand: Hand = [0, 0, 0];
  for (let slot = 0; slot < 3; slot++) {
    let remaining = draw(left.reduce((sum, weight) => sum + weight, 0));
    for (let card = 0; card < left.length; card++) {
      if (remaining < left[card]) {
        hand[slot] = card;
        left[card] = 0;
        break;
      }
      remaining -= left[card];
    }
  }
  return hand;
}

/** Opening hands never hold a support card (Guía, Borrar, Botas). */
export const openingHand = (draw: Draw) => drawHand(WEIGHTS.map((weight, card) => card >= GUIDE ? 0 : weight), draw);

function dealHand(state: SimState, draw: Draw) {
  const weights = [...WEIGHTS];
  for (const [card, active] of [[GUIDE, state.guide], [ERASE, state.erased], [BOOTS, state.boots > 0]] as const) {
    if (active || state.hand.includes(card)) weights[card] = 0;
  }
  return drawHand(weights, draw);
}

export function newSim(draw: Draw = randomDraw): SimState {
  return {
    camp: 0, turns: 0, rev: 0n, hand: openingHand(draw), guide: false, erased: false, boots: 0, active: false,
    flags: 0, best: 0, quetzals: 0, shinies: 0,
    turnsTotal: 0n, guides: 0n, erases: 0n, bootsUsed: 0n, landslides: 0n, rests: 0n, falls: 0n,
  };
}

export class SimRejected extends Error {
  constructor(readonly code: SimError) { super(code); }
}

/** Plays one card like the contract's `play`; returns the next state and the same `Turn` the contract returns. */
export function simPlay(state: SimState, card: number, expected: bigint, draw: Draw = randomDraw): { state: SimState; turn: Turn } {
  if (!Number.isInteger(card) || card < 0 || card > BOOTS) throw new SimRejected('invalidTrail');
  if (expected !== state.rev) throw new SimRejected('staleTurn');
  if (!state.hand.includes(card)) throw new SimRejected('cardNotInHand');
  const next: SimState = { ...state, hand: [...state.hand] };
  const campBefore = next.camp;
  const rested = card === CAMP;
  const costsTurn = card !== GUIDE && card !== ERASE;
  const bootGain = next.boots > 0 ? 1 : 0;
  if (costsTurn) {
    next.turns += 1;
    next.boots = Math.max(0, next.boots - 1);
  }
  let roll = 0, landslide = false, quetzal = false, shiny = false;
  if (card === GUIDE) next.guide = true;
  else if (card === ERASE) {
    next.erased = true;
    next.turns = Math.max(0, next.turns - 1);
  } else if (card === BOOTS) next.boots = 3;
  else if (card !== CAMP) {
    const [gain, threshold, penalty] = TRAIL_RULES[card];
    roll = draw(6) + 1;
    landslide = !next.guide && roll <= threshold;
    next.guide = false;
    if (landslide) next.camp = Math.max(0, campBefore - penalty);
    else {
      next.camp = Math.min(campBefore + gain + bootGain, SIM_SUMMIT);
      const sighting = draw(4_000) + 1;
      quetzal = sighting <= 200;
      shiny = sighting === 1;
    }
  }
  const { camp, turns } = next;
  next.rev += 1n;
  next.quetzals += Number(quetzal);
  next.shinies += Number(shiny);
  next.turnsTotal += BigInt(costsTurn);
  next.guides += BigInt(card === GUIDE);
  next.erases += BigInt(card === ERASE);
  next.bootsUsed += BigInt(card === BOOTS);
  next.landslides += BigInt(landslide);
  next.rests += BigInt(rested);
  const summit = camp === SIM_SUMMIT;
  if (summit) {
    next.flags += 1;
    next.best = next.best === 0 ? turns : Math.min(next.best, turns);
    Object.assign(next, { camp: 0, turns: 0, guide: false, erased: false, boots: 0, active: false, hand: openingHand(draw) });
  } else {
    next.active = true;
    next.hand = dealHand(next, draw);
  }
  return {
    state: next,
    turn: {
      card, rested, hand: next.hand, roll, landslide, camp_before: campBefore, camp,
      expires_ledger: summit ? 0 : 1, turns, summit,
      flags: next.flags, best: next.best, quetzal, shiny, quetzals: next.quetzals,
    },
  };
}

/** Ends a climb in progress like the contract's `abandon`; a no-op without one. */
export function simAbandon(state: SimState, draw: Draw = randomDraw): SimState {
  if (!state.active) return state;
  return {
    ...state, camp: 0, turns: 0, guide: false, erased: false, boots: 0, active: false,
    hand: openingHand(draw), rev: state.rev + 1n, falls: state.falls + 1n,
  };
}

/** The same shape `getStats` returns for the real game, without a clock (`minutes` is null). */
export function simStats(state: SimState) {
  return {
    best: state.best, boots: state.bootsUsed, erases: state.erases, falls: state.falls, flag_style: 0,
    flags: state.flags, guides: state.guides, landslides: state.landslides, nick: null, quetzals: state.quetzals,
    rests: state.rests, shinies: state.shinies, turns_total: state.turnsTotal,
    hand: state.hand, rev: state.rev, guide: state.guide, erased: state.erased, bootsRemaining: state.boots,
    expires_ledger: state.active ? 1 : 0, camp: state.camp, minutes: null, turns: state.turns,
  };
}
