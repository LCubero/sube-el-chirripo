import {Turn, Error, Climb, ContractEvent} from './types.js';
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
      new Spec(["AAAAAAAAACZQbGF5cyBvbmUgdHVybiBvbiBgdHJhaWxgICgwLCAxIG9yIDIpLgAAAAAABHBsYXkAAAACAAAAAAAAAAZwbGF5ZXIAAAAAABMAAAAAAAAABXRyYWlsAAAAAAAABAAAAAEAAAPpAAAH0AAAAARUdXJuAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAADdUaGUgcGxheWVyJ3MgY3VycmVudCBjbGltYiAoY2FtcCAwIGlmIG5vbmUgb3IgZXhwaXJlZCkuAAAAAAVjbGltYgAAAAAAAAEAAAAAAAAABnBsYXllcgAAAAAAEwAAAAEAAAfQAAAABUNsaW1iAAAA", "AAAAAAAAACtGbGFncyB0aGUgcGxheWVyIGhhcyBwbGFudGVkIG9uIHRoZSBzdW1taXQuAAAAAAVmbGFncwAAAAAAAAEAAAAAAAAABnBsYXllcgAAAAAAEwAAAAEAAAAE", "AAAAAAAAAB9TdW1taXRzIHJlYWNoZWQgYnkgYWxsIHBsYXllcnMuAAAAAA10b3RhbF9zdW1taXRzAAAAAAAAAAAAAAEAAAAE", "AAAAAQAAACdSZXN1bHQgb2Ygb25lIHR1cm4sIHJldHVybmVkIGJ5IGBwbGF5YC4AAAAAAAAAAARUdXJuAAAABwAAAEBUcnVlIHdoZW4gdGhlIHBsYXllciBhdm9pZGVkIHRoZSBsYW5kc2xpZGUgYW5kIGNsaW1iZWQgb25lIGNhbXAuAAAACGFkdmFuY2VkAAAAAQAAACVDYW1wIGFmdGVyIHRoaXMgdHVybiAoNiBvbiBhIHN1bW1pdCkuAAAAAAAABGNhbXAAAAAEAAAAOExhc3QgbGVkZ2VyIHdoZXJlIHRoZSBjbGltYiBzdGF5cyB2YWxpZCAoMCBvbiBhIHN1bW1pdCkuAAAADmV4cGlyZXNfbGVkZ2VyAAAAAAAEAAAAK0ZsYWdzIHRoZSBwbGF5ZXIgaGFzIHBsYW50ZWQgb24gdGhlIHN1bW1pdC4AAAAABWZsYWdzAAAAAAAABAAAADFUcmFpbCB3aXRoIHRoZSBsYW5kc2xpZGUsIHBpY2tlZCBieSB0aGUgY29udHJhY3QuAAAAAAAACWxhbmRzbGlkZQAAAAAAAAQAAAAnVHJ1ZSB3aGVuIHRoaXMgdHVybiByZWFjaGVkIHRoZSBzdW1taXQuAAAAAAZzdW1taXQAAAAAAAEAAAAkVHJhaWwgdGhlIHBsYXllciBwaWNrZWQgKDAsIDEgb3IgMikuAAAABXRyYWlsAAAAAAAABA==", "AAAAAQAAAB1BIHBsYXllcidzIGNsaW1iIGluIHByb2dyZXNzLgAAAAAAAAAAAAAFQ2xpbWIAAAAAAAACAAAAS0N1cnJlbnQgY2FtcDogMCAoU2FuIEdlcmFyZG8pIHRvIDUgKFZhbGxlIGRlIGxvcyBDb25lam9zKS4gNiBpcyB0aGUgc3VtbWl0LgAAAAAEY2FtcAAAAAQAAABJTGFzdCBsZWRnZXIgd2hlcmUgdGhpcyBjbGltYiBpcyBzdGlsbCB2YWxpZCAodGhlIGdhbWUgcnVsZSwgbm90IHRoZSBUVEwpLgAAAAAAAA5leHBpcmVzX2xlZGdlcgAAAAAABA==", "AAAABAAAAAAAAAAAAAAABUVycm9yAAAAAAAAAQAAABxUaGUgdHJhaWwgbXVzdCBiZSAwLCAxIG9yIDIuAAAADEludmFsaWRUcmFpbAAAAAE=", "AAAABQAAAD1QdWJsaXNoZWQgd2hlbiBhIHBsYXllciByZWFjaGVzIHRoZSBzdW1taXQgYW5kIHBsYW50cyBhIGZsYWcuAAAAAAAAAAAAAAZTdW1taXQAAAAAAAEAAAAGc3VtbWl0AAAAAAACAAAAAAAAAAZwbGF5ZXIAAAAAABMAAAABAAAAAAAAAAVmbGFncwAAAAAAAAQAAAAAAAAAAg==", "AAAABQAAABhQdWJsaXNoZWQgb24gZXZlcnkgdHVybi4AAAAAAAAAClR1cm5QbGF5ZWQAAAAAAAEAAAALdHVybl9wbGF5ZWQAAAAABAAAAAAAAAAGcGxheWVyAAAAAAATAAAAAQAAAAAAAAAFdHJhaWwAAAAAAAAEAAAAAAAAAAAAAAAJbGFuZHNsaWRlAAAAAAAABAAAAAAAAAAAAAAABGNhbXAAAAAEAAAAAAAAAAI="]),
      options
    );
  }

   static deploy<T = Client>(options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(null, options);
  }
  public readonly fromJson = {
    play : this.txFromJson<Result<Turn, Error>>,  climb : this.txFromJson<Climb>,  flags : this.txFromJson<number>,  total_summits : this.txFromJson<number>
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