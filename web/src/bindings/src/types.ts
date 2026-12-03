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
   * Last ledger where the climb stays valid (0 on a summit).
   */
  expires_ledger: number;
  /**
   * Flags the player has planted on the summit.
   */
  flags: number;
  landslide: boolean;
  quetzal: boolean;
  quetzals: number;
  /**
   * One six-sided die roll (1 through 6).
   */
  roll: number;
  /**
   * True when this turn reached the summit.
   */
  summit: boolean;
  /**
   * Trail the player picked (0, 1 or 2).
   */
  trail: number;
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
  /**
   * Turns played on this climb, including landslides.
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
  flag_style: number;
  flags: number;
  quetzals: number;
}

/**
 * Error Enum: Error
 */
export const Error = {
  /**
   * The trail must be 0, 1 or 2.
   */
  1 : { message: "InvalidTrail" },
  /**
   * The flag style must be in 0..6.
   */
  2 : { message: "InvalidFlag" }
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
    trail?: number;
    roll?: number;
    landslide?: boolean;
    camp?: number;
    quetzal?: boolean;
  };
}
    export type ContractEvent = SummitEvent | FlagSetEvent | TurnPlayedEvent;
    