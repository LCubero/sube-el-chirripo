import varial from '@stellar/varial-sdk';
import { networkPassphrase } from './config.ts';

import type { Message } from './i18n.ts';

export class WalletError extends Error {
  constructor(readonly key: Message) { super(key); }
}
export class WrongNetworkError extends WalletError {}

function check(result: { error?: unknown }, message: Message) {
  if (result.error) throw new WalletError(message);
}

export async function connectWallet() {
  const connection = await varial.isConnected();
  if (!connection.isConnected) return null;
  check(connection, 'detectError');
  const access = await varial.requestAccess();
  check(access, 'accessError');
  if (!access.address) throw new WalletError('addressError');
  return access.address;
}

export async function disconnectWallet() {
  check(await varial.disconnect(), 'disconnectError');
}

export async function onTestnet() {
  const network = await varial.getNetwork();
  check(network, 'networkError');
  return network.networkPassphrase === networkPassphrase;
}

export async function signForPlayer(xdr: string, address: string) {
  if (!await onTestnet()) throw new WrongNetworkError('wrongNetwork');
  const account = await varial.getAddress();
  check(account, 'accountError');
  if (account.address !== address) {
    throw new WalletError('changedAccount');
  }
  const signed = await varial.signTransaction(xdr, { address, networkPassphrase });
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
