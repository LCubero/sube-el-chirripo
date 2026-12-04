import { rpc } from '@stellar/stellar-sdk';
import { Client } from './bindings/src/index.js';
import { contractId, networkPassphrase, rpcUrl } from './config.ts';
import { decodeReturn, resolvePending, submitAction, type PendingTxError, type TxAction, type TxStep } from './tx.ts';
import { signForPlayer, onTestnet, WrongNetworkError } from './wallet.ts';

const server = new rpc.Server(rpcUrl, { timeout: 8_000 });
const reader = new Client({ contractId, networkPassphrase, rpcUrl, server });

export function decodeTurn(value: NonNullable<rpc.Api.GetSuccessfulTransactionResponse['returnValue']>) {
  return decodeReturn(reader, 'play', value);
}

export function recoverAction(error: PendingTxError) {
  return resolvePending(hash => server.getTransaction(hash), error);
}

export async function getBoard() {
  const [totals, leaderboard] = await Promise.all([reader.totals(), reader.leaderboard()]);
  return { summits: totals.result.summits, rows: leaderboard.result };
}

export async function getRankingSightings(rows: readonly { player: string }[]) {
  const records = await Promise.allSettled(rows.slice(0, 10).map(async ({ player }) => {
    const { result: { quetzals, shinies } } = await reader.player({ player });
    return [player, { normal: quetzals - shinies, shiny: shinies }] as const;
  }));
  return new Map(records.flatMap(record => record.status === 'fulfilled' ? [record.value] : []));
}

export async function getStats(player: string) {
  const [climb, record, ledger] = await Promise.all([
    reader.climb({ player }), reader.player({ player }), server.getLatestLedger(),
  ]);
  const { camp, expires_ledger, turns, hand } = climb.result;
  const active = expires_ledger > 0 && ledger.sequence <= expires_ledger;
  return {
    ...record.result,
    hand,
    rev: climb.result.rev,
    guide: active && climb.result.guide,
    erased: active && climb.result.erased,
    bootsRemaining: active ? climb.result.boots : 0,
    expires_ledger: active ? expires_ledger : 0,
    camp: active ? camp : 0,
    minutes: active ? Math.ceil((expires_ledger - ledger.sequence) * 5 / 60) : null,
    turns: active ? turns : 0,
  };
}

export async function act<A extends TxAction>(action: A, onStep: (step: TxStep) => void) {
  onStep('preparing');
  if (!await onTestnet()) throw new WrongNetworkError('wrongNetwork');
  return submitAction(action, {
    server, client: reader, onStep,
    sign: async xdr => (await signForPlayer(xdr, action.player)).signedTxXdr,
  });
}
