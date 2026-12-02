import {Turn, Error, Climb, ContractEvent} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  /**
   * Fewest turns the player took to reach the summit (0 if none).
   */
  best(args: { player: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<number>>;
  /**
   * Plays one turn on `trail` (0, 1 or 2).
   */
  play(args: { player: string | Address; trail: number }, options?: MethodOptions): Promise<AssembledTransaction<Result<Turn, Error>>>;
  /**
   * The player's current climb (camp 0 if none or expired).
   */
  climb(args: { player: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Climb>>;
  /**
   * Flags the player has planted on the summit.
   */
  flags(args: { player: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<number>>;
  /**
   * Summits reached by all players.
   */
  total_summits(options?: MethodOptions): Promise<AssembledTransaction<number>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAAAAAD1GZXdlc3QgdHVybnMgdGhlIHBsYXllciB0b29rIHRvIHJlYWNoIHRoZSBzdW1taXQgKDAgaWYgbm9uZSkuAAAAAAAABGJlc3QAAAABAAAAAAAAAAZwbGF5ZXIAAAAAABMAAAABAAAABA==", "AAAAAAAAACZQbGF5cyBvbmUgdHVybiBvbiBgdHJhaWxgICgwLCAxIG9yIDIpLgAAAAAABHBsYXkAAAACAAAAAAAAAAZwbGF5ZXIAAAAAABMAAAAAAAAABXRyYWlsAAAAAAAABAAAAAEAAAPpAAAH0AAAAARUdXJuAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAADdUaGUgcGxheWVyJ3MgY3VycmVudCBjbGltYiAoY2FtcCAwIGlmIG5vbmUgb3IgZXhwaXJlZCkuAAAAAAVjbGltYgAAAAAAAAEAAAAAAAAABnBsYXllcgAAAAAAEwAAAAEAAAfQAAAABUNsaW1iAAAA", "AAAAAAAAACtGbGFncyB0aGUgcGxheWVyIGhhcyBwbGFudGVkIG9uIHRoZSBzdW1taXQuAAAAAAVmbGFncwAAAAAAAAEAAAAAAAAABnBsYXllcgAAAAAAEwAAAAEAAAAE", "AAAAAAAAAB9TdW1taXRzIHJlYWNoZWQgYnkgYWxsIHBsYXllcnMuAAAAAA10b3RhbF9zdW1taXRzAAAAAAAAAAAAAAEAAAAE", "AAAAAQAAACdSZXN1bHQgb2Ygb25lIHR1cm4sIHJldHVybmVkIGJ5IGBwbGF5YC4AAAAAAAAAAARUdXJuAAAACgAAAC1GZXdlc3QgdHVybnMgdG8gcmVhY2ggdGhlIHN1bW1pdCAoMCBpZiBub25lKS4AAAAAAAAEYmVzdAAAAAQAAAAlQ2FtcCBhZnRlciB0aGlzIHR1cm4gKDYgb24gYSBzdW1taXQpLgAAAAAAAARjYW1wAAAABAAAAAAAAAALY2FtcF9iZWZvcmUAAAAABAAAADhMYXN0IGxlZGdlciB3aGVyZSB0aGUgY2xpbWIgc3RheXMgdmFsaWQgKDAgb24gYSBzdW1taXQpLgAAAA5leHBpcmVzX2xlZGdlcgAAAAAABAAAACtGbGFncyB0aGUgcGxheWVyIGhhcyBwbGFudGVkIG9uIHRoZSBzdW1taXQuAAAAAAVmbGFncwAAAAAAAAQAAAAAAAAACWxhbmRzbGlkZQAAAAAAAAEAAAAlT25lIHNpeC1zaWRlZCBkaWUgcm9sbCAoMSB0aHJvdWdoIDYpLgAAAAAAAARyb2xsAAAABAAAACdUcnVlIHdoZW4gdGhpcyB0dXJuIHJlYWNoZWQgdGhlIHN1bW1pdC4AAAAABnN1bW1pdAAAAAAAAQAAACRUcmFpbCB0aGUgcGxheWVyIHBpY2tlZCAoMCwgMSBvciAyKS4AAAAFdHJhaWwAAAAAAAAEAAAAMFR1cm5zIHBsYXllZCBvbiB0aGlzIGNsaW1iLCBpbmNsdWRpbmcgdGhpcyB0dXJuLgAAAAV0dXJucwAAAAAAAAQ=", "AAAAAQAAAB1BIHBsYXllcidzIGNsaW1iIGluIHByb2dyZXNzLgAAAAAAAAAAAAAFQ2xpbWIAAAAAAAADAAAAS0N1cnJlbnQgY2FtcDogMCAoU2FuIEdlcmFyZG8pIHRvIDUgKFZhbGxlIGRlIGxvcyBDb25lam9zKS4gNiBpcyB0aGUgc3VtbWl0LgAAAAAEY2FtcAAAAAQAAABJTGFzdCBsZWRnZXIgd2hlcmUgdGhpcyBjbGltYiBpcyBzdGlsbCB2YWxpZCAodGhlIGdhbWUgcnVsZSwgbm90IHRoZSBUVEwpLgAAAAAAAA5leHBpcmVzX2xlZGdlcgAAAAAABAAAADFUdXJucyBwbGF5ZWQgb24gdGhpcyBjbGltYiwgaW5jbHVkaW5nIGxhbmRzbGlkZXMuAAAAAAAABXR1cm5zAAAAAAAABA==", "AAAABAAAAAAAAAAAAAAABUVycm9yAAAAAAAAAQAAABxUaGUgdHJhaWwgbXVzdCBiZSAwLCAxIG9yIDIuAAAADEludmFsaWRUcmFpbAAAAAE=", "AAAABQAAAD1QdWJsaXNoZWQgd2hlbiBhIHBsYXllciByZWFjaGVzIHRoZSBzdW1taXQgYW5kIHBsYW50cyBhIGZsYWcuAAAAAAAAAAAAAAZTdW1taXQAAAAAAAEAAAAGc3VtbWl0AAAAAAAEAAAAAAAAAAZwbGF5ZXIAAAAAABMAAAABAAAAAAAAAAVmbGFncwAAAAAAAAQAAAAAAAAAAAAAAAV0dXJucwAAAAAAAAQAAAAAAAAAAAAAAARiZXN0AAAABAAAAAAAAAAC", "AAAABQAAABhQdWJsaXNoZWQgb24gZXZlcnkgdHVybi4AAAAAAAAAClR1cm5QbGF5ZWQAAAAAAAEAAAALdHVybl9wbGF5ZWQAAAAABQAAAAAAAAAGcGxheWVyAAAAAAATAAAAAQAAAAAAAAAFdHJhaWwAAAAAAAAEAAAAAAAAAAAAAAAEcm9sbAAAAAQAAAAAAAAAAAAAAAlsYW5kc2xpZGUAAAAAAAABAAAAAAAAAAAAAAAEY2FtcAAAAAQAAAAAAAAAAg=="]),
      options
    );
  }

   static deploy<T = Client>(options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(null, options);
  }
  public readonly fromJson = {
    best : this.txFromJson<number>,  play : this.txFromJson<Result<Turn, Error>>,  climb : this.txFromJson<Climb>,  flags : this.txFromJson<number>,  total_summits : this.txFromJson<number>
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
   * Build a topics filter row for the "TurnPlayed" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  turnPlayedEventFilter(topicValues?: { player?: string | Address }): string[] {
    return this.spec.eventTopicFilter("TurnPlayed", topicValues);
  }
}