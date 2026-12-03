import {Turn, Error, Climb, PlayerStats, Totals, LeaderRow, ContractEvent} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  /**
   * Plays a card from the current hand, or Acampar.
   */
  play(args: { player: string | Address; card: number }, options?: MethodOptions): Promise<AssembledTransaction<Result<Turn, Error>>>;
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
      new Spec(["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"]),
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