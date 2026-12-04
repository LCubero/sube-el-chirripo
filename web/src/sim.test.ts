// Parity tests: each block repeats a rule pinned by contracts/sube-el-chirripo/src/test.rs.
import { describe, expect, it } from 'vitest';
import { drawHand, newSim, openingHand, SimRejected, simAbandon, simPlay, simStats, type Draw, type Hand, type SimState } from './sim.ts';

/** Replays fixed draws: a d6 face is given as 1..6, the sighting as 1..4000, tickets as 0..total-1. */
function script(...values: number[]): Draw & { left: () => number } {
  const queue = [...values];
  const draw = ((max: number) => {
    if (!queue.length) throw new Error('no scripted draw left');
    const value = queue.shift()!;
    expect(value).toBeLessThan(max);
    return value;
  }) as Draw & { left: () => number };
  draw.left = () => queue.length;
  return draw;
}
const face = (roll: number) => roll - 1;
const sighting = (value: number) => value - 1;
// Tickets that deal Seguro, Normal, Atajo from the full weights [10,34,26,21,3,3,3].
const DEAL = [0, 0, 0];

function at(overrides: Partial<SimState> = {}): SimState {
  return { ...newSim(script(0, 0, 0)), hand: [0, 1, 2] as Hand, ...overrides };
}

describe('trail_rules_match_every_die_face', () => {
  const cases: [card: number, gain: number, threshold: number, penalty: number][] = [[0, 1, 1, 0], [1, 2, 2, 0], [2, 3, 3, 1]];
  for (const [card, gain, threshold, penalty] of cases) {
    for (let roll = 1; roll <= 6; roll++) {
      it(`card ${card}, roll ${roll}`, () => {
        const start = at({ camp: 5, active: true });
        const slide = roll <= threshold;
        const draw = script(face(roll), ...(slide ? [] : [sighting(4000)]), ...DEAL);
        const { state, turn } = simPlay(start, card, 0n, draw);
        expect(turn).toMatchObject({ card, roll, landslide: slide, camp_before: 5, camp: slide ? 5 - penalty : 5 + gain, turns: 1, rested: false, summit: false });
        expect(state.rev).toBe(1n);
        expect(draw.left()).toBe(0);
      });
    }
  }
  it('caps the step at the summit and resets the climb', () => {
    const { state, turn } = simPlay(at({ camp: 11, turns: 7, active: true }), 2, 0n, script(face(6), sighting(4000), ...DEAL));
    expect(turn).toMatchObject({ camp: 12, summit: true, turns: 8, flags: 1, best: 8, expires_ledger: 0 });
    expect(state).toMatchObject({ camp: 0, turns: 0, active: false, flags: 1, best: 8 });
    expect(state.hand.some(card => card >= 4)).toBe(false);
  });
});

it('atajo_landslide_at_base_stays_at_base', () => {
  expect(simPlay(at(), 2, 0n, script(face(1), ...DEAL)).turn).toMatchObject({ landslide: true, camp: 0 });
});

describe('rejected plays change nothing', () => {
  const start = at({ camp: 4, turns: 3, rev: 7n, active: true });
  const rejected = (card: number, expected: bigint) => {
    try { simPlay(start, card, expected, script()); } catch (error) { return (error as SimRejected).code; }
  };
  it('stale_turn_is_rejected_even_if_the_card_is_still_available', () => expect(rejected(0, 6n)).toBe('staleTurn'));
  it('invalid_trail_is_rejected_and_changes_nothing', () => expect(rejected(7, 7n)).toBe('invalidTrail'));
  it('card_not_in_hand_changes_nothing', () => expect(rejected(3, 7n)).toBe('cardNotInHand'));
  it('leaves the state untouched', () => expect(start).toMatchObject({ camp: 4, turns: 3, rev: 7n, hand: [0, 1, 2] }));
  it('hand_revision_rejects_reuse_across_plays', () => {
    const { state } = simPlay(start, 0, 7n, script(face(1), ...DEAL));
    expect(() => simPlay(state, 0, 7n, script())).toThrow(SimRejected);
  });
});

it('acampar_renews_the_window_and_deals_without_rolling', () => {
  const draw = script(...DEAL);
  const { state, turn } = simPlay(at({ hand: [3, 0, 1], camp: 2, active: true }), 3, 0n, draw);
  expect(turn).toMatchObject({ rested: true, roll: 0, camp: 2, turns: 1, quetzal: false });
  expect(state.rests).toBe(1n);
  expect(draw.left()).toBe(0);
});

describe('dealt_hands_are_weighted_distinct_and_exclude_repeated_bonuses', () => {
  it('picks by ticket boundaries and never repeats a card', () => {
    // Total 100: Seguro 0..9, Normal 10..43; after removing Seguro the total is 90.
    expect(drawHand([10, 34, 26, 21, 3, 3, 3], script(9, 0, 0))).toEqual([0, 1, 2]);
    expect(drawHand([10, 34, 26, 21, 3, 3, 3], script(10, 99 - 34, 0))).toEqual([1, 6, 0]);
  });
  it('excludes a support card that was in the old hand, even unplayed', () => {
    // Without Guía the total is 97; ticket 96 would be Botas (the last weight).
    const { turn } = simPlay(at({ hand: [3, 4, 0] }), 3, 0n, script(96, 0, 0));
    expect(turn.hand).toEqual([6, 0, 1]);
  });
  it('active_boots_are_excluded_even_when_absent_from_the_previous_hand', () => {
    const { turn } = simPlay(at({ hand: [3, 0, 1], boots: 3 }), 3, 0n, script(96, 0, 0));
    expect(turn.hand[0]).toBe(5);
  });
  it('opening hands hold no support card', () => {
    expect(openingHand(script(90, 0, 0))).toEqual([3, 0, 1]);
  });
});

it('cumulative_stats_count_turns_landslides_and_rests', () => {
  let state = at({ hand: [0, 3, 1] });
  state = simPlay(state, 0, 0n, script(face(1), 0, 0, 0)).state; // landslide on Seguro; deals Seguro, Normal, Atajo
  state = simPlay(state, 0, 1n, script(face(2), sighting(4000), 90, 0, 0)).state; // deals Acampar first
  state = simPlay(state, 3, 2n, script(...DEAL)).state;
  expect(simStats(state)).toMatchObject({ turns_total: 3n, landslides: 1n, rests: 1n, camp: 1, turns: 3 });
});

it('summit_updates_counters_and_keeps_the_fastest_climb', () => {
  let state = at({ camp: 11, turns: 9, active: true, flags: 1, best: 6 });
  const first = simPlay(state, 0, 0n, script(face(6), sighting(4000), ...DEAL));
  expect(first.turn).toMatchObject({ summit: true, flags: 2, best: 6, turns: 10 });
  state = { ...first.state, camp: 11, turns: 3, active: true, hand: [0, 1, 2] };
  expect(simPlay(state, 0, 1n, script(face(6), sighting(4000), ...DEAL)).turn).toMatchObject({ flags: 3, best: 4 });
});

describe('quetzal sightings', () => {
  it('quetzals_only_on_safe_turns_and_counted', () => {
    expect(simPlay(at(), 0, 0n, script(face(2), sighting(200), ...DEAL)).turn).toMatchObject({ quetzal: true, shiny: false, quetzals: 1 });
    expect(simPlay(at(), 0, 0n, script(face(2), sighting(201), ...DEAL)).turn).toMatchObject({ quetzal: false, quetzals: 0 });
    // A landslide draws no sighting at all.
    expect(simPlay(at(), 0, 0n, script(face(1), ...DEAL)).turn.quetzal).toBe(false);
  });
  it('shiny_counts_as_a_quetzal_without_changing_record_or_ranking_rules', () => {
    const { state, turn } = simPlay(at(), 0, 0n, script(face(2), sighting(1), ...DEAL));
    expect(turn).toMatchObject({ quetzal: true, shiny: true, quetzals: 1 });
    expect(state).toMatchObject({ shinies: 1, best: 0 });
  });
});

it('guia_protects_exactly_one_trail_and_survives_acampar_and_borrar', () => {
  let state = at({ hand: [4, 3, 5] });
  state = simPlay(state, 4, 0n, script(...DEAL)).state;
  expect(state).toMatchObject({ guide: true, turns: 0 });
  state = simPlay({ ...state, hand: [3, 5, 0] }, 3, 1n, script(...DEAL)).state;
  state = simPlay({ ...state, hand: [5, 0, 1] }, 5, 2n, script(...DEAL)).state;
  expect(state.guide).toBe(true);
  const protectedTurn = simPlay({ ...state, hand: [2, 0, 1] }, 2, 3n, script(face(1), sighting(4000), ...DEAL));
  expect(protectedTurn.turn).toMatchObject({ roll: 1, landslide: false, camp: 3 });
  expect(protectedTurn.state.guide).toBe(false);
  expect(simPlay({ ...protectedTurn.state, hand: [2, 0, 1] }, 2, 4n, script(face(1), ...DEAL)).turn.landslide).toBe(true);
});

it('borrar_floors_at_zero_and_cannot_be_dealt_again_that_climb', () => {
  const { state, turn } = simPlay(at({ hand: [5, 0, 1] }), 5, 0n, script(96, 0, 0));
  expect(turn).toMatchObject({ turns: 0, roll: 0 });
  expect(state.erased).toBe(true);
  expect(turn.hand).not.toContain(5);
});

it('botas_boosts_only_successful_trails_for_three_paid_plays', () => {
  let state = simPlay(at({ hand: [6, 0, 1] }), 6, 0n, script(...DEAL)).state;
  expect(state).toMatchObject({ boots: 3, turns: 1, camp: 0 });
  state = simPlay(state, 0, 1n, script(face(2), sighting(4000), ...DEAL)).state; // +1 +1 boost
  expect(state).toMatchObject({ camp: 2, boots: 2 });
  state = simPlay(state, 0, 2n, script(face(1), ...DEAL)).state; // landslide spends a charge
  expect(state).toMatchObject({ camp: 2, boots: 1 });
  state = simPlay({ ...state, hand: [4, 0, 1] }, 4, 3n, script(...DEAL)).state; // Guía is free
  expect(state.boots).toBe(1);
  state = simPlay(state, 1, 4n, script(face(6), sighting(4000), ...DEAL)).state; // the last charge still boosts
  expect(state).toMatchObject({ camp: 5, boots: 0 });
});

it('borrar_reduces_summit_record_but_not_paid_turns', () => {
  const { state, turn } = simPlay(at({ hand: [5, 0, 1], camp: 11, turns: 6, active: true }), 5, 0n, script(...DEAL));
  expect(turn.turns).toBe(5);
  const summit = simPlay(state, 0, 1n, script(face(6), sighting(4000), ...DEAL));
  expect(summit.turn).toMatchObject({ summit: true, turns: 6, best: 6 });
  expect(summit.state.turnsTotal).toBe(1n);
});

describe('abandon_preserves_the_record_but_not_the_climb', () => {
  it('clears a climb in progress and counts a fall', () => {
    const state = simAbandon(at({ camp: 4, turns: 3, active: true, flags: 2, best: 9, rev: 5n }), script(0, 0, 0));
    expect(state).toMatchObject({ camp: 0, turns: 0, active: false, flags: 2, best: 9, rev: 6n, falls: 1n });
  });
  it('is a no-op without a climb', () => {
    const start = at();
    expect(simAbandon(start, script())).toBe(start);
  });
});
