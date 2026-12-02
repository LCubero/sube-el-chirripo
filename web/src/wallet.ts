import varial from '@stellar/varial-sdk';
import { networkPassphrase } from './config.ts';

export class WalletError extends Error {}
export class WrongNetworkError extends WalletError {}

function check(result: { error?: unknown }, message: string) {
  if (result.error) throw new WalletError(message);
}

export async function connectWallet() {
  const connection = await varial.isConnected();
  if (!connection.isConnected) return null;
  check(connection, 'No pudimos detectar Varial.');
  const access = await varial.requestAccess();
  check(access, 'No se concedió acceso a la billetera.');
  if (!access.address) throw new Error('Varial no devolvió una dirección.');
  return access.address;
}

export async function disconnectWallet() {
  check(await varial.disconnect(), 'No pudimos desconectar Varial.');
}

export async function onTestnet() {
  const network = await varial.getNetwork();
  check(network, 'No pudimos consultar la red de Varial.');
  return network.networkPassphrase === networkPassphrase;
}

export async function signForPlayer(xdr: string, address: string) {
  if (!await onTestnet()) throw new WrongNetworkError('Cambia a Testnet en Varial para jugar.');
  const account = await varial.getAddress();
  check(account, 'No pudimos consultar la cuenta activa en Varial.');
  if (account.address !== address) {
    throw new WalletError('Cambiaste de cuenta en Varial. Desconecta y vuelve a conectar.');
  }
  const signed = await varial.signTransaction(xdr, { address, networkPassphrase });
  check(signed, 'No se firmó la transacción en Varial.');
  if (!signed.signedTxXdr || signed.signerAddress !== address) {
    throw new WalletError('Varial no devolvió una firma de la cuenta conectada.');
  }
  return signed;
}
