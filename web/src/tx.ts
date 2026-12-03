import { BASE_FEE, Contract, Operation, SorobanDataBuilder, Transaction, TransactionBuilder, rpc } from '@stellar/stellar-sdk';
import type { xdr } from '@stellar/stellar-sdk';
import type { Client, Turn } from './bindings/src/index.js';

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
export type TxAction = { method: 'play'; player: string; trail: number }
  | { method: 'set_flag'; player: string; style: number };
type TxIssue = 'unfunded' | 'restoreRequired' | 'simulationFailed' | 'resourceFailed'
  | 'pending' | 'invalidTrail' | 'invalidFlag' | 'unconfirmed';
export class TxError extends Error {
  constructor(readonly key: TxIssue, readonly code: string, readonly hash?: string) { super(code); }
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
        if (error.value === 1) return 'invalidTrail';
        if (error.value === 2) return 'invalidFlag';
      }
    }
  }
  if (/Error\(Contract,\s*#1\)/.test(reason)) return 'invalidTrail';
  if (/Error\(Contract,\s*#2\)/.test(reason)) return 'invalidFlag';
  if (/entryarchived/i.test(reason)) return 'restoreRequired';
  if (budgetError || /resource|budget|footprint|insufficient.*fee/i.test(reason)) return 'resourceFailed';
  return fallback;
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

async function beforeDeadline<T>(task: Promise<T>, remaining: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([task, new Promise<undefined>(resolve => { timer = setTimeout(resolve, remaining); })]);
  } finally {
    clearTimeout(timer);
  }
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export async function submitAction<A extends TxAction>(action: A, { server, client, sign, onStep }: SubmitOptions):
  Promise<{ value: ActionResult<A>; hash: string }> {
  let hash: string | undefined;
  const { networkPassphrase: passphrase } = client.options;
  function step(next: TxStep) {
    console.info('[chirripo]', next, hash ?? '');
    onStep?.(next);
  }
  // Signs with the wallet, submits and waits (bounded) for a final status.
  async function signSendConfirm(tx: Transaction) {
    step('signature');
    const signed = TransactionBuilder.fromXDR(await sign(tx.toXDR()), passphrase);
    const expectedHash = tx.hash();
    const signedHash = signed.hash();
    if (!(signed instanceof Transaction) || !expectedHash.every((byte, i) => byte === signedHash[i])) {
      throw new TxError('unconfirmed', 'SIGNED_TRANSACTION_CHANGED');
    }
    hash = Array.from(expectedHash, byte => byte.toString(16).padStart(2, '0')).join('');
    step('sending');
    const sent = await server.sendTransaction(signed).catch(() => {
      throw new TxError('pending', 'SUBMISSION_UNKNOWN', hash);
    });
    if (sent.status !== 'PENDING' && sent.status !== 'DUPLICATE') {
      const code = sent.errorResult ? resultCode(sent.errorResult) : sent.status;
      throw new TxError(classify(sent.diagnosticEvents, code, 'unconfirmed'), code, hash);
    }
    step('confirming');
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      const result = await beforeDeadline(server.getTransaction(hash).catch(() => undefined), deadline - Date.now());
      if (result?.status === rpc.Api.GetTransactionStatus.FAILED) {
        const code = resultCode(result.resultXdr);
        throw new TxError(classify(result.diagnosticEventsXdr, code, 'unconfirmed'), code, hash);
      }
      if (result?.status === rpc.Api.GetTransactionStatus.SUCCESS) return result;
      await sleep(Math.min(5_000, Math.max(0, deadline - Date.now())));
    }
    throw new TxError('pending', 'CONFIRMATION_TIMEOUT', hash);
  }
  try {
    step('preparing');
    const { method, ...args } = action;
    const { contractId, networkPassphrase } = client.options;
    const loadAccount = () => server.getAccount(action.player).catch((error: unknown) => {
      if (error instanceof Error && error.message === `Account not found: ${action.player}`) {
        throw new TxError('unfunded', 'ACCOUNT_NOT_FOUND');
      }
      throw new TxError('unconfirmed', 'ACCOUNT_LOOKUP_FAILED');
    });
    const simulate = async () => {
      const account = await loadAccount();
      const built = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase })
        .addOperation(new Contract(contractId).call(method, ...client.spec.funcArgsToScVals(method, args)))
        .setTimeout(120).build();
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
      // build() adds the preamble's resource fee to this inclusion fee.
      const restore = new TransactionBuilder(await loadAccount(), { fee: BASE_FEE, networkPassphrase })
        .setSorobanData(restoreData).addOperation(Operation.restoreFootprint({})).setTimeout(120).build();
      await signSendConfirm(restore);
      hash = undefined;
      ({ raw, simulation } = await simulate());
      if (rpc.Api.isSimulationRestore(simulation)) throw new TxError('restoreRequired', 'RESTORE_REQUIRED');
    }
    if (rpc.Api.isSimulationError(simulation)) {
      const issue = classify(simulation.events, simulation.error, 'simulationFailed');
      throw new TxError(issue, simulationCode(simulation.error));
    }
    const data = simulation.transactionData.build();
    const margin = resourceMargin({ ...data.resources, fee: BigInt(simulation.minResourceFee) });
    const adjusted = new SorobanDataBuilder(data)
      .setResources(margin.instructions, margin.diskReadBytes, margin.writeBytes)
      .setResourceFee(margin.fee.toString()).build();
    const assembled = rpc.assembleTransaction(raw, simulation).build();
    const tx = TransactionBuilder.cloneFrom(assembled).setSorobanData(adjusted).build();
    const result = await signSendConfirm(tx);
    const returned = result.returnValue;
    if (!returned) throw new TxError('unconfirmed', 'MISSING_RETURN_VALUE', hash);
    const value = client.spec.funcResToNative(method, returned).unwrap() as ActionResult<A>;
    console.info('[chirripo]', 'SUCCESS', hash);
    return { value, hash: hash as string };
  } catch (error) {
    console.warn('[chirripo]', error instanceof TxError ? error.code : 'ACTION_FAILED', hash ?? '');
    throw error;
  }
}
