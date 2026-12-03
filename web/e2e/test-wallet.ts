import { Keypair, Transaction, TransactionBuilder } from '@stellar/stellar-sdk';
import { networkPassphrase } from '../src/config.ts';
import type { Message } from '../src/i18n.ts';

declare global {
  interface Window {
    __E2E_SECRET__?: string;
    __E2E_REJECT_NEXT__?: boolean;
    __E2E_NETWORK__?: string;
  }
}

export class WalletError extends Error {
  constructor(readonly key: Message) { super(key); }
}
export class WrongNetworkError extends WalletError {}

let identity: Keypair | undefined;

export async function connectWallet() {
  if (!window.__E2E_SECRET__) return null;
  try {
    identity = Keypair.fromSecret(window.__E2E_SECRET__);
    return identity.publicKey();
  } catch { throw new WalletError('accessError'); }
}

export async function disconnectWallet() { identity = undefined; }

export async function onTestnet() {
  return (window.__E2E_NETWORK__ ?? networkPassphrase) === networkPassphrase;
}

export async function signForPlayer(xdr: string, address: string) {
  if (!await onTestnet()) throw new WrongNetworkError('wrongNetwork');
  const signer = identity;
  if (!signer || signer.publicKey() !== address) throw new WalletError('changedAccount');
  if (window.__E2E_REJECT_NEXT__) {
    window.__E2E_REJECT_NEXT__ = false;
    throw new WalletError('signatureRejected');
  }
  const tx = TransactionBuilder.fromXDR(xdr, networkPassphrase);
  if (!(tx instanceof Transaction) || tx.source !== address) throw new WalletError('signerError');
  tx.sign(signer);
  return { signedTxXdr: tx.toXDR(), signerAddress: address };
}
