import { BASE_FEE, Contract, Keypair, Operation, SorobanDataBuilder, Transaction, TransactionBuilder, rpc, xdr } from '@stellar/stellar-sdk';
import type { Client, Turn } from './bindings/src/index.js';

export const MAX_TOTAL_FEE_STROOPS = 20_000_000;

function checkFee(resourceFee: bigint) {
  if (BigInt(BASE_FEE) + resourceFee > MAX_TOTAL_FEE_STROOPS) throw new TxError('feeTooHigh', 'FEE_CAP');
}

export const REFUNDABLE_BUFFER_STROOPS = 2_000_000n;

export type ResourceBudget = { instructions: number; diskReadBytes: number; writeBytes: number; fee: bigint };
export function resourceMargin(budget: ResourceBudget): ResourceBudget {
  return {
    instructions: Math.ceil(budget.instructions * 1.25),
    diskReadBytes: Math.ceil((budget.diskReadBytes + 2048) * 1.25),
    writeBytes: Math.ceil((budget.writeBytes + 1024) * 1.5),
    fee: (budget.fee * 3n + 1n) / 2n,
  };
}

export type TxStep = 'preparing' | 'signature' | 'sending' | 'confirming';
export type TxAction = { method: 'play'; player: string; card: number; expected: bigint }
  | { method: 'set_flag'; player: string; style: number }
  | { method: 'set_nick'; player: string; nick: string }
  | { method: 'clear_nick'; player: string }
  | { method: 'abandon'; player: string };
type TxIssue = 'unfunded' | 'restoreRequired' | 'simulationFailed' | 'resourceFailed'
  | 'pending' | 'expired' | 'feeTooHigh' | 'invalidTrail' | 'invalidFlag' | 'invalidNick' | 'cardNotInHand' | 'staleTurn' | 'unconfirmed';
export class TxError extends Error {
  constructor(readonly key: TxIssue, readonly code: string, readonly hash?: string) { super(code); }
}

export class PendingTxError extends TxError {
  constructor(code: 'SUBMISSION_UNKNOWN' | 'CONFIRMATION_TIMEOUT', readonly hash: string, readonly expiresAt: number, readonly restoring = false, readonly submissionLedger?: number) {
    super('pending', code, hash);
  }
}

type SubmitOptions = {
  server: rpc.Server;
  client: Client;
  sign: (xdr: string) => Promise<string>;
  onStep?: (step: TxStep) => void;
};

type ActionResult<A extends TxAction> = A['method'] extends 'play' ? Turn : null;

function classify(events: xdr.DiagnosticEvent[] | undefined, reason: string, fallback: TxIssue): TxIssue {
  let budgetError = false;
  for (const { event } of events ?? []) {
    const errors = [...event.body.value.topics, event.body.value.data];
    for (const item of errors) {
      if (item.type !== 'scvError') continue;
      const error = item.value;
      budgetError ||= error.type === 'sceBudget';
      if (error.type === 'sceContract') {
        if (error.value === 5) return 'staleTurn';
        if (error.value === 4) return 'invalidNick';
        if (error.value === 3) return 'cardNotInHand';
        if (error.value === 1) return 'invalidTrail';
        if (error.value === 2) return 'invalidFlag';
      }
    }
  }
  if (/Error\(Contract,\s*#5\)/.test(reason)) return 'staleTurn';
  if (/Error\(Contract,\s*#4\)/.test(reason)) return 'invalidNick';
  if (/Error\(Contract,\s*#3\)/.test(reason)) return 'cardNotInHand';
  if (/Error\(Contract,\s*#1\)/.test(reason)) return 'invalidTrail';
  if (/Error\(Contract,\s*#2\)/.test(reason)) return 'invalidFlag';
  if (/entryarchived/i.test(reason)) return 'restoreRequired';
  if (budgetError || /resource|budget|footprint|insufficient.*fee/i.test(reason)) return 'resourceFailed';
  return fallback;
}

function diagnosticCode(events: xdr.DiagnosticEvent[] | undefined, reason: string) {
  function strings(value: xdr.ScVal): string[] {
    if (value.type === 'scvString' || value.type === 'scvSymbol') return [value.value];
    if (value.type === 'scvVec') return (value.value ?? []).flatMap(strings);
    return [];
  }
  const text = [reason, ...(events ?? []).flatMap(({ event }) => {
    const { topics, data } = event.body.value;
    return [...topics, data].flatMap(strings);
  })].join(' ');
  if (/outside of the footprint/i.test(text)) return 'FOOTPRINT';
  if (/resources exceeds|resource_limit_exceeded/i.test(text)) return 'RESOURCES';
}

function failure(events: xdr.DiagnosticEvent[] | undefined, reason: string, fallback: 'unconfirmed' | 'simulationFailed', hash?: string) {
  const diagnostic = diagnosticCode(events, reason);
  return diagnostic ? new TxError(fallback, diagnostic, hash)
    : new TxError(classify(events, reason, fallback), fallback === 'simulationFailed' ? simulationCode(reason) : reason, hash);
}

function resultCode(result?: xdr.TransactionResult): string {
  const body = result?.result;
  if (!body) return 'NO_RESULT';
  if (body.type !== 'txFailed') return body.type;
  const operations = body.value.map(op => op.type === 'opInner' ? op.value.value.type : op.type);
  return [body.type, ...operations].join(':');
}

function simulationCode(reason: string): string {
  if (/footprint/i.test(reason)) return 'FOOTPRINT';
  if (/byte.write|write bytes/i.test(reason)) return 'WRITE_BYTES';
  if (/byte.read|read bytes/i.test(reason)) return 'READ_BYTES';
  if (/resource|budget/i.test(reason)) return 'RESOURCE_LIMIT';
  if (/trapped|unreachable/i.test(reason)) return 'CONTRACT_TRAPPED';
  return 'SIMULATION_REJECTED';
}

export function confirmationFailure(result: rpc.Api.GetFailedTransactionResponse, hash: string) {
  return failure(result.diagnosticEventsXdr, resultCode(result.resultXdr), 'unconfirmed', hash);
}

export function decodeReturn<M extends TxAction['method']>(client: Client, method: M, value: xdr.ScVal) {
  if (method === 'abandon' || method === 'clear_nick') {
    client.spec.funcResToNative(method, value); // Validate the void ABI result.
    return null as (M extends 'play' ? Turn : null);
  }
  return client.spec.funcResToNative(method, value).unwrap() as (M extends 'play' ? Turn : null);
}

async function beforeDeadline<T>(task: Promise<T>, remaining: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([task, new Promise<undefined>(resolve => { timer = setTimeout(resolve, remaining); })]);
  } finally {
    clearTimeout(timer);
  }
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export async function resolvePending(getTransaction: rpc.Server['getTransaction'], { hash, expiresAt, submissionLedger }: PendingTxError) {
  const deadline = Date.now() + 180_000;
  let firstLedgerAfterExpiry: number | undefined;
  while (Date.now() < deadline) {
    const result = await beforeDeadline(getTransaction(hash).catch(() => undefined), Math.min(8_000, deadline - Date.now()));
    if (result?.status === rpc.Api.GetTransactionStatus.SUCCESS || result?.status === rpc.Api.GetTransactionStatus.FAILED) return result;
    // Require a subsequent closed ledger, not just another poll of the same ledger.
    if (result?.status === rpc.Api.GetTransactionStatus.NOT_FOUND && result.latestLedgerCloseTime > expiresAt
      && submissionLedger !== undefined && result.oldestLedger <= submissionLedger) {
      firstLedgerAfterExpiry ??= result.latestLedger;
      if (result.latestLedger > firstLedgerAfterExpiry) return { status: 'EXPIRED' as const };
    }
    await sleep(Math.min(5_000, Math.max(0, deadline - Date.now())));
  }
  return { status: 'UNKNOWN' as const };
}

export async function submitAction<A extends TxAction>(action: A, { server, client, sign, onStep }: SubmitOptions):
  Promise<{ value: ActionResult<A>; hash: string }> {
  let hash: string | undefined;
  const { networkPassphrase: passphrase } = client.options;
  function step(next: TxStep) {
    console.info('[chirripo]', next, hash?.slice(0, 8) ?? '');
    onStep?.(next);
  }
  // Signs with the wallet, submits and waits (bounded) for a final status.
  async function signSendConfirm(tx: Transaction, submissionLedger: number) {
    step('signature');
    const signed = TransactionBuilder.fromXDR(await sign(tx.toXDR()), passphrase);
    const expectedHash = tx.hash();
    const signedHash = signed.hash();
    if (!(signed instanceof Transaction) || !expectedHash.every((byte, i) => byte === signedHash[i])) {
      throw new TxError('unconfirmed', 'SIGNED_TRANSACTION_CHANGED');
    }
    if (signed.signatures.length !== 1 || !Keypair.fromPublicKey(action.player).verify(expectedHash, signed.signatures[0].signature)) {
      throw new TxError('unconfirmed', 'BAD_SIGNATURE');
    }
    const expiresAt = Number(tx.timeBounds?.maxTime);
    const txHash = Array.from(expectedHash, byte => byte.toString(16).padStart(2, '0')).join('');
    hash = txHash;
    const restoring = tx.operations[0].type === 'restoreFootprint';
    if (expiresAt < Math.floor(Date.now() / 1_000)) throw new TxError('expired', 'TX_EXPIRED');
    step('sending');
    const sent = await server.sendTransaction(signed).catch(() => {
      throw new PendingTxError('SUBMISSION_UNKNOWN', txHash, expiresAt, restoring, submissionLedger);
    });
    if (sent.status !== 'PENDING' && sent.status !== 'DUPLICATE') {
      const code = sent.errorResult ? resultCode(sent.errorResult) : sent.status;
      throw failure(sent.diagnosticEvents, code, 'unconfirmed', hash);
    }
    step('confirming');
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      const result = await beforeDeadline(server.getTransaction(hash).catch(() => undefined), deadline - Date.now());
      if (result?.status === rpc.Api.GetTransactionStatus.FAILED) {
        throw confirmationFailure(result, txHash);
      }
      if (result?.status === rpc.Api.GetTransactionStatus.SUCCESS) return result;
      await sleep(Math.min(5_000, Math.max(0, deadline - Date.now())));
    }
    throw new PendingTxError('CONFIRMATION_TIMEOUT', txHash, expiresAt, restoring, submissionLedger);
  }
  try {
    step('preparing');
    const { method, ...args } = action;
    const { contractId, networkPassphrase } = client.options;
    const loadAccount = () => server.getAccount(action.player).catch(async () => {
      const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(action.player).xdrPublicKey() }));
      const ledger = await server.getLedgerEntries(key).catch(() => {
        throw new TxError('simulationFailed', 'RPC_UNAVAILABLE');
      });
      if (ledger.entries.length === 0) throw new TxError('unfunded', 'ACCOUNT_NOT_FOUND');
      throw new TxError('simulationFailed', 'RPC_UNAVAILABLE');
    });
    const simulate = async () => {
      const account = await loadAccount();
      const built = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase })
        .addOperation(new Contract(contractId).call(method, ...client.spec.funcArgsToScVals(method, args)))
        .setTimeout(180).build();
      const result = await server.simulateTransaction(built).catch(() => {
        throw new TxError('simulationFailed', 'RPC_UNAVAILABLE');
      });
      return { raw: built, simulation: result };
    };
    let { raw, simulation } = await simulate();
    if (rpc.Api.isSimulationRestore(simulation)) {
      // An archived record (for example, after ~30 idle days): restore it with a
      // wallet-signed RestoreFootprint transaction, then simulate the turn again.
      console.info('[chirripo]', 'restore');
      const restoreData = simulation.restorePreamble.transactionData.build();
      checkFee(restoreData.resourceFee);
      // build() adds the preamble's resource fee to this inclusion fee.
      const restore = new TransactionBuilder(await loadAccount(), { fee: BASE_FEE, networkPassphrase })
        .setSorobanData(restoreData).addOperation(Operation.restoreFootprint({})).setTimeout(180).build();
      await signSendConfirm(restore, simulation.latestLedger);
      hash = undefined;
      ({ raw, simulation } = await simulate());
      if (rpc.Api.isSimulationRestore(simulation)) throw new TxError('restoreRequired', 'RESTORE_REQUIRED');
    }
    if (rpc.Api.isSimulationError(simulation)) {
      throw failure(simulation.events, simulation.error, 'simulationFailed');
    }
    const data = simulation.transactionData.build();
    const margin = resourceMargin({ ...data.resources, fee: BigInt(simulation.minResourceFee) });
    // The real play can reach the summit and grow the leaderboard even when simulation did not.
    // Hold extra refundable rent only for plays; the same fee cap still applies.
    const fee = margin.fee + (method === 'play' ? REFUNDABLE_BUFFER_STROOPS : 0n);
    checkFee(fee);
    const adjusted = new SorobanDataBuilder(data)
      .setResources(margin.instructions, margin.diskReadBytes, margin.writeBytes)
      .setResourceFee(fee.toString()).build();
    const assembled = rpc.assembleTransaction(raw, simulation).build();
    const tx = TransactionBuilder.cloneFrom(assembled, { fee: BASE_FEE }).setSorobanData(adjusted).build();
    // The simulation ledger is a conservative pre-submission lower bound, even if send loses its response.
    const result = await signSendConfirm(tx, simulation.latestLedger);
    const returned = result.returnValue;
    if (!returned) throw new TxError('unconfirmed', 'MISSING_RETURN_VALUE', hash);
    const value = decodeReturn(client, method, returned) as ActionResult<A>;
    console.info('[chirripo]', 'SUCCESS', hash?.slice(0, 8));
    return { value, hash: hash as string };
  } catch (error) {
    console.warn('[chirripo]', error instanceof TxError ? error.code : 'ACTION_FAILED', hash?.slice(0, 8) ?? '');
    throw error;
  }
}
