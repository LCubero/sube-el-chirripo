import {Address} from '@stellar/stellar-sdk';

    /**
 * Result of one turn, returned by `play`.
 */
export interface Turn {
  /**
   * True when the player avoided the landslide and climbed one camp.
   */
  advanced: boolean;
  /**
   * Camp after this turn (6 on a summit).
   */
  camp: number;
  /**
   * Last ledger where the climb stays valid (0 on a summit).
   */
  expires_ledger: number;
  /**
   * Flags the player has planted on the summit.
   */
  flags: number;
  /**
   * Trail with the landslide, picked by the contract.
   */
  landslide: number;
  /**
   * True when this turn reached the summit.
   */
  summit: boolean;
  /**
   * Trail the player picked (0, 1 or 2).
   */
  trail: number;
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
}

/**
 * Error Enum: Error
 */
export const Error = {
  /**
   * The trail must be 0, 1 or 2.
   */
  1 : { message: "InvalidTrail" }
}

/**
 * Published when a player reaches the summit and plants a flag.
 */
export interface SummitEvent {
  name: "Summit";
  data: {
    player: string;
    flags?: number;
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
    landslide?: number;
    camp?: number;
  };
}
    export type ContractEvent = SummitEvent | TurnPlayedEvent;
    