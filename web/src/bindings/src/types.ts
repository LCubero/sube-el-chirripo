import {Address} from '@stellar/stellar-sdk';

    /**
 * Result of one turn, returned by `play`.
 */
export interface Turn {
  /**
   * Fewest turns to reach the summit (0 if none).
   */
  best: number;
  /**
   * Camp after this turn (6 on a summit).
   */
  camp: number;
  camp_before: number;
  /**
   * Trail card (0 through 2) or Acampar (3).
   */
  card: number;
  /**
   * Last ledger where the climb stays valid (0 on a summit).
   */
  expires_ledger: number;
  /**
   * Flags the player has planted on the summit.
   */
  flags: number;
  /**
   * Next hand (the starting hand on a summit).
   */
  hand: [number, number];
  landslide: boolean;
  quetzal: boolean;
  quetzals: number;
  rested: boolean;
  /**
   * One six-sided die roll (1 through 6), or 0 when resting.
   */
  roll: number;
  /**
   * True when this turn reached the summit.
   */
  summit: boolean;
  /**
   * Turns played on this climb, including this turn.
   */
  turns: number;
}

/**
 * A player's climb in progress.
 */
export interface Climb {
  /**
   * Current camp: 0 (San Gerardo) to 5 (Valle de los Conejos). 6 is the summit.
   */
  camp: number;
  /**
   * Last ledger where this climb is still valid (the game rule, not the TTL).
   */
  expires_ledger: number;
  hand: [number, number];
  /**
   * Turns played on this climb, including landslides and rests.
   */
  turns: number;
}

/**
 * Struct: Totals
 */
export interface Totals {
  summits: number;
  turns: bigint;
}

/**
 * Struct: LeaderRow
 */
export interface LeaderRow {
  best: number;
  flag_style: number;
  flags: number;
  player: string;
  quetzals: number;
}

/**
 * Struct: PlayerStats
 */
export interface PlayerStats {
  best: number;
  falls: bigint;
  flag_style: number;
  flags: number;
  landslides: bigint;
  quetzals: number;
  rests: bigint;
  turns_total: bigint;
}

/**
 * Error Enum: Error
 */
export const Error = {
  /**
   * The card id must be in 0..=3.
   */
  1 : { message: "InvalidTrail" },
  /**
   * The flag style must be in 0..6.
   */
  2 : { message: "InvalidFlag" },
  3 : { message: "CardNotInHand" }
}

/**
 * Published when a player reaches the summit and plants a flag.
 */
export interface SummitEvent {
  name: "Summit";
  data: {
    player: string;
    flags?: number;
    turns?: number;
    best?: number;
  };
}

/**
 * Published when a player chooses a flag style.
 */
export interface FlagSetEvent {
  name: "FlagSet";
  data: {
    player: string;
    style?: number;
  };
}

/**
 * Published on every turn.
 */
export interface TurnPlayedEvent {
  name: "TurnPlayed";
  data: {
    player: string;
    card?: number;
    rested?: boolean;
    roll?: number;
    landslide?: boolean;
    camp?: number;
    quetzal?: boolean;
  };
}
    export type ContractEvent = SummitEvent | FlagSetEvent | TurnPlayedEvent;
    