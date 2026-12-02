import { SentTransaction } from '@stellar/stellar-sdk/contract';
import './style.css';
import type { Turn } from './bindings/src/index.js';
import { contractId } from './config.ts';
import { getStats, getTotalSummits, play } from './game.ts';
import { camps, locale, preference, remember, t, toggleLocale, trails } from './i18n.ts';
import type { Message } from './i18n.ts';
import { renderMountain } from './mountain.ts';
import { connectWallet, disconnectWallet, onTestnet, WalletError, WrongNetworkError } from './wallet.ts';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const connect = el<HTMLButtonElement>('connect');
const refresh = el<HTMLButtonElement>('refresh');
const install = el<HTMLAnchorElement>('install');
const friendbot = el<HTMLAnchorElement>('friendbot');
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-trail]')];
const contract = el<HTMLAnchorElement>('contract');
contract.href = 'https://stellar.expert/explorer/testnet/contract/' + contractId;
contract.textContent = contractId.slice(0, 4) + '…' + contractId.slice(-4);
contract.title = contractId;

let theme = preference('chirripo-theme', 'dark', 'light');
let player: string | null = null;
let testnet = false;
let pending = false;
let revision = 0;
let lastStats: Awaited<ReturnType<typeof getStats>> | undefined;
let total: number | undefined;
let summitPreview: ReturnType<typeof setTimeout> | undefined;
let outcome: Turn | undefined;
let message: Message = 'disconnected';
let notices: Message[] = [];

function updateCopy() {
  document.documentElement.lang = locale;
  document.documentElement.dataset.theme = theme;
  document.title = t('title');
  for (const node of document.querySelectorAll<HTMLElement>('[data-msg]')) node.textContent = t(node.dataset.msg as Message);
  for (const node of document.querySelectorAll<HTMLElement>('[data-label]')) node.setAttribute('aria-label', t(node.dataset.label as Message));
  el('theme').textContent = t(theme === 'dark' ? 'light' : 'dark');
  el('language').textContent = t('language');
  el('language').lang = locale === 'es' ? 'en' : 'es';
  el('rule-rows').replaceChildren(...trails.map((trail, index) => {
    const odds = t('odds', trail.denominator);
    const button = buttons[index];
    const nameText = t(trail.name);
    const caption = t('caption', trail.gain, odds);
    const drop = trail.descends ? [t('down')] : [];
    button.setAttribute('aria-label', [nameText, caption, ...drop].join(', '));
    button.querySelector('.trail-name')!.textContent = nameText;
    const parts = (values: string[]) => values.map(value => {
      const part = document.createElement('span');
      part.textContent = value;
      return part;
    });
    button.querySelector('.trail-desktop')!.replaceChildren(...parts([drop.length ? `${caption},` : caption, ...drop]));
    button.querySelector('.trail-mobile')!.replaceChildren(...parts([trail.gain, odds, ...drop]));
    const row = document.createElement('tr');
    const name = document.createElement('th');
    name.scope = 'row';
    name.textContent = t(trail.name);
    row.append(name);
    for (const value of [trail.gain, odds, t(trail.descends ? 'downRule' : 'stay')]) row.insertCell().textContent = value;
    return row;
  }));
}

function describeTurn(turn: Turn) {
  if (turn.summit) return t('summit', turn.turns, turn.flags, turn.best);
  const name = camps[turn.camp].name;
  const gain = turn.camp - turn.camp_before;
  const event = turn.landslide
    ? (gain < 0 ? t('slideDown', name) : t('slideStay', t(trails[turn.trail].name), name))
    : (gain === 1 ? t('climbOne', name) : t('climbMany', gain, name));
  return t('roll', turn.roll, event);
}

function renderBanner() {
  const tone = outcome ? (outcome.summit ? 'summit' : outcome.landslide ? 'danger' : 'safe')
    : message === 'signing' ? 'signing'
    : message === 'wrongNetwork' || message === 'unconfirmed' || notices.includes('wrongNetwork') ? 'danger' : 'info';
  const icon = { info: 'info', danger: 'alert', safe: 'check', signing: 'clock', summit: 'flag' }[tone];
  el('banner').dataset.tone = tone;
  document.getElementById('banner-icon')!.setAttribute('href', '#i-' + icon);
  el('banner-title').textContent = outcome ? describeTurn(outcome) : t(message);
  el('banner-detail').textContent = [
    ...(message === 'disconnected' ? [t('disabled')] : []),
    ...notices.map(key => t(key)),
  ].join(' ');
}

function syncControls() {
  connect.disabled = refresh.disabled = pending;
  connect.classList.toggle('connect', !player);
  const connectLabel = t(player ? 'disconnect' : 'connect');
  connect.setAttribute('aria-label', connectLabel);
  connect.querySelector('.connect-full')!.textContent = connectLabel;
  connect.querySelector('.connect-short')!.textContent = t(player ? 'disconnect' : 'connectShort');
  el('address').hidden = refresh.hidden = !player;
  el('address').classList.toggle('wrong', Boolean(player && !testnet));
  el('address').textContent = player ? player.slice(0, 6) + '…' + player.slice(-4) : '';
  for (const button of buttons) button.disabled = pending || !player || !testnet;
}

function showStats() {
  const stats = lastStats;
  const altitude = (value: number) => t('altitude', value);
  const camp = camps[stats?.camp ?? 0];
  el('camp').textContent = camp.name;
  el('altitude').textContent = altitude(camp.altitude);
  el('time').textContent = stats?.minutes == null ? t('empty') : t('minutes', stats.minutes);
  el('total').textContent = total == null ? t('empty') : String(total);
  for (const key of ['flags', 'turns', 'best'] as const) {
    const value = stats?.[key];
    el(key).textContent = value == null || (key === 'best' && value === 0) ? t('empty') : String(value);
  }
  const mapCamp = summitPreview === undefined ? (stats?.camp ?? 0) : 6;
  renderMountain(mapCamp, Boolean(summitPreview !== undefined || stats?.flags), altitude,
    t('mapDescription', camps.map(c => `${c.name} (${altitude(c.altitude)})`).join(', '), camps[mapCamp].name, stats?.flags ?? 0));
}

function stopSummitPreview() {
  clearTimeout(summitPreview);
  summitPreview = undefined;
}

function setMessage(next: Message) {
  message = next;
  outcome = undefined;
  notices = [];
  renderBanner();
}

async function busy(action: () => Promise<void>) {
  if (pending) return;
  pending = true;
  revision++;
  syncControls();
  try { await action(); }
  finally { pending = false; syncControls(); }
}

function saveStats(stats: NonNullable<typeof lastStats>) {
  lastStats = stats;
  total = stats.summits;
  showStats();
}

async function refreshPlayer(address: string) {
  const [network, stats] = await Promise.allSettled([onTestnet(), getStats(address)]);
  testnet = network.status === 'fulfilled' && network.value;
  notices = [];
  if (network.status === 'rejected') notices.push('networkFailed');
  else if (!testnet) notices.push('wrongNetwork');
  if (stats.status === 'rejected') notices.push('statsFailed');
  else saveStats(stats.value);
  renderBanner();
}

async function refreshQuietly(reportInitialFailure = false) {
  if (pending || (!reportInitialFailure && document.hidden)) return;
  const address = player;
  const ticket = ++revision;
  try {
    if (address) {
      const stats = await getStats(address);
      if (ticket === revision) saveStats(stats);
    } else {
      const summits = await getTotalSummits();
      if (ticket === revision) { total = summits; showStats(); }
    }
  } catch {
    if (reportInitialFailure && ticket === revision) { notices = ['statsFailed']; renderBanner(); }
    // Leave the previously displayed values in place.
  }
}

connect.addEventListener('click', () => void busy(async () => {
  install.hidden = friendbot.hidden = true;
  try {
    if (player) {
      await disconnectWallet();
      player = null;
      testnet = false;
      lastStats = undefined;
      stopSummitPreview();
      showStats();
      setMessage('disconnected');
      return;
    }
    player = await connectWallet();
    if (!player) {
      install.hidden = false;
      setMessage('missing');
      return;
    }
    setMessage('connected');
    await refreshPlayer(player);
  } catch (error) {
    setMessage(error instanceof WalletError ? error.key : 'walletFailed');
  }
}));

refresh.addEventListener('click', () => void busy(async () => {
  if (!player) return;
  friendbot.hidden = true;
  setMessage('consulted');
  await refreshPlayer(player);
}));

for (const button of buttons) button.addEventListener('click', () => void busy(async () => {
  if (!player || !testnet) return;
  const address = player;
  friendbot.hidden = true;
  stopSummitPreview();
  showStats();
  setMessage('signing');
  try {
    testnet = await onTestnet();
    if (!testnet) { setMessage('wrongNetwork'); return; }
    const turn = await play(address, Number(button.dataset.trail));
    outcome = turn;
    lastStats = {
      camp: turn.summit ? 0 : turn.camp,
      minutes: null,
      flags: turn.flags, turns: turn.summit ? 0 : turn.turns, best: turn.best,
      summits: total ?? 0,
    };
    if (turn.summit) {
      summitPreview = setTimeout(() => { summitPreview = undefined; showStats(); }, 3_200);
    }
    showStats();
    renderBanner();
    await refreshPlayer(address);
  } catch (error) {
    if (error instanceof Error && error.message === 'Account not found: ' + address) {
      friendbot.href = 'https://friendbot.stellar.org/?addr=' + encodeURIComponent(address);
      friendbot.hidden = false;
      setMessage('unfunded');
    } else if (error instanceof WalletError) {
      if (error instanceof WrongNetworkError) testnet = false;
      setMessage(error.key);
    } else if (error instanceof SentTransaction.Errors.TransactionStillPending) {
      setMessage('pending');
    } else if (error instanceof Error && error.message.includes('InvalidTrail')) {
      setMessage('invalidTrail');
    } else {
      setMessage('unconfirmed');
    }
  }
}));

function renderPreferences() { updateCopy(); syncControls(); showStats(); renderBanner(); }
el('theme').addEventListener('click', () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  remember('chirripo-theme', theme);
  renderPreferences();
});
el('language').addEventListener('click', () => { toggleLocale(); renderPreferences(); });
renderPreferences();
void refreshQuietly(true);
setInterval(() => void refreshQuietly(), 30_000);
