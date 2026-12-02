import { rpc } from '@stellar/stellar-sdk';
import { Client } from './bindings/src/index.js';
import type { Turn } from './bindings/src/index.js';
import { camps, contractId, networkPassphrase, rpcUrl } from './config.ts';
import { signForPlayer } from './wallet.ts';

const options = { contractId, networkPassphrase, rpcUrl, restore: false };
const reader = new Client(options);
const server = new rpc.Server(rpcUrl);

export async function getStats(player: string) {
  const [climb, flags, summits, ledger] = await Promise.all([
    reader.climb({ player }), reader.flags({ player }),
    reader.total_summits(), server.getLatestLedger(),
  ]);
  const { camp, expires_ledger } = climb.result;
  const active = expires_ledger > 0 && ledger.sequence <= expires_ledger;
  return {
    camp: active ? camp : 0,
    minutes: active ? Math.ceil((expires_ledger - ledger.sequence) * 5 / 60) : null,
    flags: flags.result,
    summits: summits.result,
  };
}

export async function play(player: string, trail: number) {
  // restore: true lets the SDK restore archived entries (e.g. flags after ~30
  // idle days) before the turn, if the simulation asks for it.
  const client = new Client({ ...options, publicKey: player, restore: true });
  const transaction = await client.play({ player, trail });
  const sent = await transaction.signAndSend({
    signTransaction: (xdr) => signForPlayer(xdr, player),
  });
  return sent.result.unwrap();
}

export function describeTurn(turn: Turn) {
  if (turn.summit) return '¡Cumbre! Plantaste tu bandera #' + turn.flags;
  const camp = camps[turn.camp].name;
  return turn.advanced
    ? '¡Sendero seguro! Subiste a ' + camp
    : 'Derrumbe en el sendero ' + (turn.landslide + 1) + ': te quedas en ' + camp;
}
