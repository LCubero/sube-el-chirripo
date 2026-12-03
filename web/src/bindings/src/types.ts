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
   * Route step after this play (12 on a summit).
   */
  camp: number;
  camp_before: number;
  /**
   * Card id (0 through 6).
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
  hand: [number, number, number];
  landslide: boolean;
  quetzal: boolean;
  quetzals: number;
  rested: boolean;
  /**
   * One six-sided die roll (1 through 6), or 0 on non-trail cards.
   */
  roll: number;
  shiny: boolean;
  /**
   * True when this turn reached the summit.
   */
  summit: boolean;
  /**
   * Net turns on this climb.
   */
  turns: number;
}

/**
 * A player's climb in progress.
 */
export interface Climb {
  boots: number;
  /**
   * Current route step: two steps per camp; summit is step 12.
   */
  camp: number;
  erased: boolean;
  /**
   * Last ledger where this climb is still valid (the game rule, not the TTL).
   */
  expires_ledger: number;
  guide: boolean;
  hand: [number, number, number];
  /**
   * Opaque, strictly increasing hand revision; also advances on expiry and abandon, not a play count.
   */
  rev: bigint;
  /**
   * Net turns on this climb, including landslides and rests.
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
  nick: string;
  player: string;
  quetzals: number;
}

/**
 * Struct: PlayerStats
 */
export interface PlayerStats {
  best: number;
  boots: bigint;
  erases: bigint;
  falls: bigint;
  flag_style: number;
  flags: number;
  guides: bigint;
  landslides: bigint;
  nick: string | null;
  quetzals: number;
  rests: bigint;
  /**
   * Opaque, strictly increasing hand revision; also advances on expiry and abandon, not a play count.
   */
  rev: bigint;
  shinies: number;
  turns_total: bigint;
}

/**
 * Error Enum: Error
 */
export const Error = {
  /**
   * The card id must be in 0..=6.
   */
  1 : { message: "InvalidTrail" },
  /**
   * The flag style must be in 0..6.
   */
  2 : { message: "InvalidFlag" },
  3 : { message: "CardNotInHand" },
  4 : { message: "InvalidNick" },
  5 : { message: "StaleTurn" }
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
    