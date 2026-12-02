import { SentTransaction } from '@stellar/stellar-sdk/contract';
import './style.css';
import { camps, contractId } from './config.ts';
import { describeTurn, getStats, play } from './game.ts';
import { mountain } from './mountain.ts';
import { connectWallet, disconnectWallet, onTestnet, WalletError, WrongNetworkError } from './wallet.ts';

function element<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const wallet = element<HTMLButtonElement>('wallet');
const refresh = element<HTMLButtonElement>('refresh');
const install = element<HTMLAnchorElement>('install');
const friendbot = element<HTMLAnchorElement>('friendbot');
const status = element('status');
const trails = document.querySelectorAll<HTMLButtonElement>('[data-trail]');
const contract = element<HTMLAnchorElement>('contract');
contract.href = 'https://stellar.expert/explorer/testnet/contract/' + contractId;
contract.textContent = contractId;

let player: string | null = null;
let testnet = false;
let pending = false;
// Last stats read from the network; kept on screen if a later read fails.
let lastStats: Awaited<ReturnType<typeof getStats>> | undefined;
const AUTO_REFRESH_MS = 30_000;
const switchNetwork = 'Cambia a Testnet en Varial para jugar.';

function syncControls() {
  wallet.disabled = pending;
  wallet.textContent = player ? 'Desconectar' : 'Conectar con Varial';
  element('account').textContent = player
    ? player.slice(0, 6) + '…' + player.slice(-4)
    : 'Sin billetera conectada';
  refresh.hidden = !player;
  refresh.disabled = pending;
  for (const button of trails) button.disabled = pending || !player || !testnet;
}

function showStats(stats?: Awaited<ReturnType<typeof getStats>>) {
  element('mountain').innerHTML = mountain(stats?.camp ?? null);
  element('camp').textContent = stats ? camps[stats.camp].name : '—';
  element('time').textContent = stats?.minutes == null ? '—' : '≈ ' + stats.minutes + ' min';
  element('flags').textContent = stats ? String(stats.flags) : '—';
  element('summits').textContent = stats ? String(stats.summits) : '—';
}

async function busy(action: () => Promise<void>) {
  if (pending) return;
  pending = true;
  syncControls();
  try {
    await action();
  } finally {
    pending = false;
    syncControls();
  }
}

async function refreshPlayer(address: string, message: string) {
  const [network, stats] = await Promise.allSettled([onTestnet(), getStats(address)]);
  testnet = network.status === 'fulfilled' && network.value;
  if (network.status === 'rejected') message += ' No pudimos comprobar la red de Varial.';
  else if (!testnet) message += ' ' + switchNetwork;
  if (stats.status === 'rejected') message += ' No pudimos actualizar tus datos de Testnet.';
  else lastStats = stats.value;
  showStats(lastStats);
  status.textContent = message;
}

// Keeps the camp and the remaining time current, so an expired climb shows up
// without a click. Quiet: it never touches the status message.
setInterval(() => {
  if (!player || pending || document.hidden) return;
  const address = player;
  getStats(address).then((stats) => {
    if (player !== address || pending) return;
    lastStats = stats;
    showStats(stats);
  }, () => undefined);
}, AUTO_REFRESH_MS);

wallet.addEventListener('click', () => void busy(async () => {
  install.hidden = true;
  friendbot.hidden = true;
  try {
    if (player) {
      await disconnectWallet();
      player = null;
      testnet = false;
      lastStats = undefined;
      showStats();
      status.textContent = 'Conecta tu billetera para jugar.';
      return;
    }
    player = await connectWallet();
    if (!player) {
      install.hidden = false;
      status.textContent = 'No encontramos Varial. Instala o activa la extensión para jugar.';
      return;
    }
    await refreshPlayer(player, 'Billetera conectada.');
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'No pudimos acceder a Varial.';
  }
}));

refresh.addEventListener('click', () => void busy(async () => {
  if (player) await refreshPlayer(player, 'Consulta de la partida.');
}));

for (const button of trails) button.addEventListener('click', () => void busy(async () => {
  if (!player || !testnet) return;
  const address = player;
  friendbot.hidden = true;
  status.textContent = 'Preparando el turno. Confirma la firma en Varial.';
  try {
    testnet = await onTestnet();
    if (!testnet) {
      status.textContent = switchNetwork;
      return;
    }
    const outcome = describeTurn(await play(address, Number(button.dataset.trail)));
    status.textContent = outcome;
    await refreshPlayer(address, outcome);
  } catch (error) {
    if (error instanceof Error && error.message === 'Account not found: ' + address) {
      friendbot.href = 'https://friendbot.stellar.org/?addr=' + encodeURIComponent(address);
      friendbot.hidden = false;
      status.textContent = 'No encontramos tu cuenta en Testnet. Si aún no está financiada, pide XLM de prueba con Friendbot.';
    } else if (error instanceof WalletError) {
      if (error instanceof WrongNetworkError) testnet = false;
      status.textContent = error.message;
    } else if (error instanceof SentTransaction.Errors.TransactionStillPending) {
      status.textContent = 'El turno sigue pendiente. Actualiza los datos antes de volver a jugar.';
    } else {
      status.textContent = 'No pudimos confirmar el turno. Revisa la firma y la red en Varial, y actualiza los datos antes de volver a jugar.';
    }
  }
}));

showStats();
