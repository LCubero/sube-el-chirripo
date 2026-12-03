import varial from '@stellar/varial-sdk';
import { networkPassphrase } from './config.ts';

import type { Message } from './i18n.ts';

export class WalletError extends Error {
  constructor(readonly key: Message) { super(key); }
}
export class WrongNetworkError extends WalletError {}

async function withDeadline<T>(call: Promise<T>, ms = 15_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([call, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new WalletError('walletTimeout')), ms);
    })]);
  } finally { clearTimeout(timer); }
}

function check(result: { error?: unknown }, message: Message) {
  if (result.error) throw new WalletError(message);
}

export async function connectWallet() {
  const connection = await withDeadline(varial.isConnected());
  if (!connection.isConnected) return null;
  check(connection, 'detectError');
  const access = await withDeadline(varial.requestAccess());
  check(access, 'accessError');
  if (!access.address) throw new WalletError('addressError');
  return access.address;
}

export async function disconnectWallet() {
  check(await withDeadline(varial.disconnect()), 'disconnectError');
}

export async function onTestnet() {
  const network = await withDeadline(varial.getNetwork());
  check(network, 'networkError');
  return network.networkPassphrase === networkPassphrase;
}

export async function signForPlayer(xdr: string, address: string) {
  if (!await onTestnet()) throw new WrongNetworkError('wrongNetwork');
  const account = await withDeadline(varial.getAddress());
  check(account, 'accountError');
  if (account.address !== address) {
    throw new WalletError('changedAccount');
  }
  const signed = await withDeadline(varial.signTransaction(xdr, { address, networkPassphrase }), 180_000);
  if (signed.error) {
    const error: unknown = signed.error;
    const detail = typeof error === 'string' ? error : (error as { message?: unknown }).message;
    const code = typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
    if (String(code) === '4001' || /reject|declin|denied|cancel/i.test(String(detail))) {
      throw new WalletError('signatureRejected');
    }
    throw new WalletError('signError');
  }
  if (!signed.signedTxXdr || signed.signerAddress !== address) {
    throw new WalletError('signerError');
  }
  return signed;
}
