import {Turn, Error, Climb, PlayerStats, Totals, LeaderRow, ContractEvent} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  /**
   * Plays one card if `expected` matches the current hand's `rev`, an opaque, strictly increasing hand revision that also advances on expiry and abandon (not a play count).
   */
  play(args: { player: string | Address; card: number; expected: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<Turn, Error>>>;
  /**
   * The player's current climb (camp 0 if none or expired).
   */
  climb(args: { player: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Climb>>;
  /**
   * The player's record (all zeros if none).
   */
  player(args: { player: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<PlayerStats>>;
  /**
   * Summits and turns played by all players.
   */
  totals(options?: MethodOptions): Promise<AssembledTransaction<Totals>>;
  /**
   * Ends a live climb without changing the opening hand or record.
   */
  abandon(args: { player: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  get_nick(args: { player: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<string>>;
  set_flag(args: { player: string | Address; style: number }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  set_nick(args: { player: string | Address; nick: string }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  clear_nick(args: { player: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * The top ten summit records, ranked by best turns, flags and quetzals.
   */
  leaderboard(options?: MethodOptions): Promise<AssembledTransaction<Array<LeaderRow>>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAAAAAKhQbGF5cyBvbmUgY2FyZCBpZiBgZXhwZWN0ZWRgIG1hdGNoZXMgdGhlIGN1cnJlbnQgaGFuZCdzIGByZXZgLCBhbiBvcGFxdWUsIHN0cmljdGx5IGluY3JlYXNpbmcgaGFuZCByZXZpc2lvbiB0aGF0IGFsc28gYWR2YW5jZXMgb24gZXhwaXJ5IGFuZCBhYmFuZG9uIChub3QgYSBwbGF5IGNvdW50KS4AAAAEcGxheQAAAAMAAAAAAAAABnBsYXllcgAAAAAAEwAAAAAAAAAEY2FyZAAAAAQAAAAAAAAACGV4cGVjdGVkAAAABgAAAAEAAAPpAAAH0AAAAARUdXJuAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAADdUaGUgcGxheWVyJ3MgY3VycmVudCBjbGltYiAoY2FtcCAwIGlmIG5vbmUgb3IgZXhwaXJlZCkuAAAAAAVjbGltYgAAAAAAAAEAAAAAAAAABnBsYXllcgAAAAAAEwAAAAEAAAfQAAAABUNsaW1iAAAA", "AAAAAAAAAChUaGUgcGxheWVyJ3MgcmVjb3JkIChhbGwgemVyb3MgaWYgbm9uZSkuAAAABnBsYXllcgAAAAAAAQAAAAAAAAAGcGxheWVyAAAAAAATAAAAAQAAB9AAAAALUGxheWVyU3RhdHMA", "AAAAAAAAAChTdW1taXRzIGFuZCB0dXJucyBwbGF5ZWQgYnkgYWxsIHBsYXllcnMuAAAABnRvdGFscwAAAAAAAAAAAAEAAAfQAAAABlRvdGFscwAA", "AAAAAAAAAD5FbmRzIGEgbGl2ZSBjbGltYiB3aXRob3V0IGNoYW5naW5nIHRoZSBvcGVuaW5nIGhhbmQgb3IgcmVjb3JkLgAAAAAAB2FiYW5kb24AAAAAAQAAAAAAAAAGcGxheWVyAAAAAAATAAAAAA==", "AAAAAAAAAAAAAAAIZ2V0X25pY2sAAAABAAAAAAAAAAZwbGF5ZXIAAAAAABMAAAABAAAAEA==", "AAAAAAAAAAAAAAAIc2V0X2ZsYWcAAAACAAAAAAAAAAZwbGF5ZXIAAAAAABMAAAAAAAAABXN0eWxlAAAAAAAABAAAAAEAAAPpAAAAAgAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAAAAAAAAIc2V0X25pY2sAAAACAAAAAAAAAAZwbGF5ZXIAAAAAABMAAAAAAAAABG5pY2sAAAAQAAAAAQAAA+kAAAACAAAH0AAAAAVFcnJvcgAAAA==", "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"]),
      options
    );
  }

   static deploy<T = Client>(options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(null, options);
  }
  public readonly fromJson = {
    play : this.txFromJson<Result<Turn, Error>>,  climb : this.txFromJson<Climb>,  player : this.txFromJson<PlayerStats>,  totals : this.txFromJson<Totals>,  abandon : this.txFromJson<void>,  get_nick : this.txFromJson<string>,  set_flag : this.txFromJson<Result<null, Error>>,  set_nick : this.txFromJson<Result<null, Error>>,  clear_nick : this.txFromJson<void>,  leaderboard : this.txFromJson<Array<LeaderRow>>
  };

  /** @deprecated Use fromJson instead. */
  public readonly fromJSON = this.fromJson;

  /**
   * Parse a raw contract event (topics + data) into a typed {@link ContractEvent}.
   */
  parseEvent(topics: xdr.ScVal[] | string[], data: xdr.ScVal | string): ContractEvent | undefined {
    return this.spec.parseEvent(topics, data) as ContractEvent | undefined;
  }
  /**
   * Build a topics filter row for the "Summit" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  summitEventFilter(topicValues?: { player?: string | Address }): string[] {
    return this.spec.eventTopicFilter("Summit", topicValues);
  }
  /**
   * Build a topics filter row for the "FlagSet" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  flagSetEventFilter(topicValues?: { player?: string | Address }): string[] {
    return this.spec.eventTopicFilter("FlagSet", topicValues);
  }
  /**
   * Build a topics filter row for the "TurnPlayed" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  turnPlayedEventFilter(topicValues?: { player?: string | Address }): string[] {
    return this.spec.eventTopicFilter("TurnPlayed", topicValues);
  }
}