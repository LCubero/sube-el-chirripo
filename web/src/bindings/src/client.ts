import {Turn, Error, Climb, PlayerStats, Totals, LeaderRow, ContractEvent} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  /**
   * Plays one turn on `trail` (0, 1 or 2).
   */
  play(args: { player: string | Address; trail: number }, options?: MethodOptions): Promise<AssembledTransaction<Result<Turn, Error>>>;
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
  set_flag(args: { player: string | Address; style: number }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * The top ten summit records, ranked by best turns, flags and quetzals.
   */
  leaderboard(options?: MethodOptions): Promise<AssembledTransaction<Array<LeaderRow>>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAAAAACZQbGF5cyBvbmUgdHVybiBvbiBgdHJhaWxgICgwLCAxIG9yIDIpLgAAAAAABHBsYXkAAAACAAAAAAAAAAZwbGF5ZXIAAAAAABMAAAAAAAAABXRyYWlsAAAAAAAABAAAAAEAAAPpAAAH0AAAAARUdXJuAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAADdUaGUgcGxheWVyJ3MgY3VycmVudCBjbGltYiAoY2FtcCAwIGlmIG5vbmUgb3IgZXhwaXJlZCkuAAAAAAVjbGltYgAAAAAAAAEAAAAAAAAABnBsYXllcgAAAAAAEwAAAAEAAAfQAAAABUNsaW1iAAAA", "AAAAAAAAAChUaGUgcGxheWVyJ3MgcmVjb3JkIChhbGwgemVyb3MgaWYgbm9uZSkuAAAABnBsYXllcgAAAAAAAQAAAAAAAAAGcGxheWVyAAAAAAATAAAAAQAAB9AAAAALUGxheWVyU3RhdHMA", "AAAAAAAAAChTdW1taXRzIGFuZCB0dXJucyBwbGF5ZWQgYnkgYWxsIHBsYXllcnMuAAAABnRvdGFscwAAAAAAAAAAAAEAAAfQAAAABlRvdGFscwAA", "AAAAAAAAAAAAAAAIc2V0X2ZsYWcAAAACAAAAAAAAAAZwbGF5ZXIAAAAAABMAAAAAAAAABXN0eWxlAAAAAAAABAAAAAEAAAPpAAAAAgAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAAEVUaGUgdG9wIHRlbiBzdW1taXQgcmVjb3JkcywgcmFua2VkIGJ5IGJlc3QgdHVybnMsIGZsYWdzIGFuZCBxdWV0emFscy4AAAAAAAALbGVhZGVyYm9hcmQAAAAAAAAAAAEAAAPqAAAH0AAAAAlMZWFkZXJSb3cAAAA=", "AAAAAQAAACdSZXN1bHQgb2Ygb25lIHR1cm4sIHJldHVybmVkIGJ5IGBwbGF5YC4AAAAAAAAAAARUdXJuAAAADAAAAC1GZXdlc3QgdHVybnMgdG8gcmVhY2ggdGhlIHN1bW1pdCAoMCBpZiBub25lKS4AAAAAAAAEYmVzdAAAAAQAAAAlQ2FtcCBhZnRlciB0aGlzIHR1cm4gKDYgb24gYSBzdW1taXQpLgAAAAAAAARjYW1wAAAABAAAAAAAAAALY2FtcF9iZWZvcmUAAAAABAAAADhMYXN0IGxlZGdlciB3aGVyZSB0aGUgY2xpbWIgc3RheXMgdmFsaWQgKDAgb24gYSBzdW1taXQpLgAAAA5leHBpcmVzX2xlZGdlcgAAAAAABAAAACtGbGFncyB0aGUgcGxheWVyIGhhcyBwbGFudGVkIG9uIHRoZSBzdW1taXQuAAAAAAVmbGFncwAAAAAAAAQAAAAAAAAACWxhbmRzbGlkZQAAAAAAAAEAAAAAAAAAB3F1ZXR6YWwAAAAAAQAAAAAAAAAIcXVldHphbHMAAAAEAAAAJU9uZSBzaXgtc2lkZWQgZGllIHJvbGwgKDEgdGhyb3VnaCA2KS4AAAAAAAAEcm9sbAAAAAQAAAAnVHJ1ZSB3aGVuIHRoaXMgdHVybiByZWFjaGVkIHRoZSBzdW1taXQuAAAAAAZzdW1taXQAAAAAAAEAAAAkVHJhaWwgdGhlIHBsYXllciBwaWNrZWQgKDAsIDEgb3IgMikuAAAABXRyYWlsAAAAAAAABAAAADBUdXJucyBwbGF5ZWQgb24gdGhpcyBjbGltYiwgaW5jbHVkaW5nIHRoaXMgdHVybi4AAAAFdHVybnMAAAAAAAAE", "AAAAAQAAAB1BIHBsYXllcidzIGNsaW1iIGluIHByb2dyZXNzLgAAAAAAAAAAAAAFQ2xpbWIAAAAAAAADAAAAS0N1cnJlbnQgY2FtcDogMCAoU2FuIEdlcmFyZG8pIHRvIDUgKFZhbGxlIGRlIGxvcyBDb25lam9zKS4gNiBpcyB0aGUgc3VtbWl0LgAAAAAEY2FtcAAAAAQAAABJTGFzdCBsZWRnZXIgd2hlcmUgdGhpcyBjbGltYiBpcyBzdGlsbCB2YWxpZCAodGhlIGdhbWUgcnVsZSwgbm90IHRoZSBUVEwpLgAAAAAAAA5leHBpcmVzX2xlZGdlcgAAAAAABAAAADFUdXJucyBwbGF5ZWQgb24gdGhpcyBjbGltYiwgaW5jbHVkaW5nIGxhbmRzbGlkZXMuAAAAAAAABXR1cm5zAAAAAAAABA==", "AAAAAQAAAAAAAAAAAAAABlRvdGFscwAAAAAAAgAAAAAAAAAHc3VtbWl0cwAAAAAEAAAAAAAAAAV0dXJucwAAAAAAAAY=", "AAAAAQAAAAAAAAAAAAAACUxlYWRlclJvdwAAAAAAAAUAAAAAAAAABGJlc3QAAAAEAAAAAAAAAApmbGFnX3N0eWxlAAAAAAAEAAAAAAAAAAVmbGFncwAAAAAAAAQAAAAAAAAABnBsYXllcgAAAAAAEwAAAAAAAAAIcXVldHphbHMAAAAE", "AAAAAQAAAAAAAAAAAAAAC1BsYXllclN0YXRzAAAAAAQAAAAAAAAABGJlc3QAAAAEAAAAAAAAAApmbGFnX3N0eWxlAAAAAAAEAAAAAAAAAAVmbGFncwAAAAAAAAQAAAAAAAAACHF1ZXR6YWxzAAAABA==", "AAAABAAAAAAAAAAAAAAABUVycm9yAAAAAAAAAgAAABxUaGUgdHJhaWwgbXVzdCBiZSAwLCAxIG9yIDIuAAAADEludmFsaWRUcmFpbAAAAAEAAAAfVGhlIGZsYWcgc3R5bGUgbXVzdCBiZSBpbiAwLi42LgAAAAALSW52YWxpZEZsYWcAAAAAAg==", "AAAABQAAAD1QdWJsaXNoZWQgd2hlbiBhIHBsYXllciByZWFjaGVzIHRoZSBzdW1taXQgYW5kIHBsYW50cyBhIGZsYWcuAAAAAAAAAAAAAAZTdW1taXQAAAAAAAEAAAAGc3VtbWl0AAAAAAAEAAAAAAAAAAZwbGF5ZXIAAAAAABMAAAABAAAAAAAAAAVmbGFncwAAAAAAAAQAAAAAAAAAAAAAAAV0dXJucwAAAAAAAAQAAAAAAAAAAAAAAARiZXN0AAAABAAAAAAAAAAC", "AAAABQAAAC1QdWJsaXNoZWQgd2hlbiBhIHBsYXllciBjaG9vc2VzIGEgZmxhZyBzdHlsZS4AAAAAAAAAAAAAB0ZsYWdTZXQAAAAAAQAAAAhmbGFnX3NldAAAAAIAAAAAAAAABnBsYXllcgAAAAAAEwAAAAEAAAAAAAAABXN0eWxlAAAAAAAABAAAAAAAAAAC", "AAAABQAAABhQdWJsaXNoZWQgb24gZXZlcnkgdHVybi4AAAAAAAAAClR1cm5QbGF5ZWQAAAAAAAEAAAALdHVybl9wbGF5ZWQAAAAABgAAAAAAAAAGcGxheWVyAAAAAAATAAAAAQAAAAAAAAAFdHJhaWwAAAAAAAAEAAAAAAAAAAAAAAAEcm9sbAAAAAQAAAAAAAAAAAAAAAlsYW5kc2xpZGUAAAAAAAABAAAAAAAAAAAAAAAEY2FtcAAAAAQAAAAAAAAAAAAAAAdxdWV0emFsAAAAAAEAAAAAAAAAAg=="]),
      options
    );
  }

   static deploy<T = Client>(options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(null, options);
  }
  public readonly fromJson = {
    play : this.txFromJson<Result<Turn, Error>>,  climb : this.txFromJson<Climb>,  player : this.txFromJson<PlayerStats>,  totals : this.txFromJson<Totals>,  set_flag : this.txFromJson<Result<null, Error>>,  leaderboard : this.txFromJson<Array<LeaderRow>>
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