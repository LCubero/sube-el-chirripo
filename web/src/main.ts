import './style.css';
import type { Turn } from './bindings/src/index.js';
import { contractId } from './config.ts';
import { act, decodeTurn, getStats, getBoard, recoverAction } from './game.ts';
import { flagIcon, flagNames } from './flags.ts';
import { confirmationFailure, PendingTxError, TxError, type TxAction, type TxStep } from './tx.ts';
import { camps, locale, preference, remember, t, setLocale, trails } from './i18n.ts';
import type { Message } from './i18n.ts';
import { renderMountain } from './mountain.ts';
import { animateMarker, animateLandslide, animateSummit, animateQuetzal, showDie } from './effects.ts';
import { createSound } from './sound.ts';
import { connectWallet, disconnectWallet, onTestnet, WalletError, WrongNetworkError } from './wallet.ts';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const sound = createSound();
const soundButton = el<HTMLButtonElement>('sound');
const landscape = document.querySelector<SVGSVGElement>('#landscape')!;
const die = document.querySelector<SVGElement>('#die')!;
let rolling = false;
function showSoundPreference() {
  soundButton.setAttribute('aria-pressed', String(sound.enabled));
  soundButton.title = t(sound.enabled ? 'soundOff' : 'soundOn');
  el('sound-icon').setAttribute('href', sound.enabled ? '#i-speaker' : '#i-muted');
}
soundButton.addEventListener('click', () => { sound.toggle(); showSoundPreference(); });
document.addEventListener('click', event => {
  if (event.isTrusted && !soundButton.contains(event.target as Node)) sound.unlock();
}, { capture: true });

const connect = el<HTMLButtonElement>('connect');
const refresh = el<HTMLButtonElement>('refresh');
const install = el<HTMLAnchorElement>('install');
const friendbot = el<HTMLAnchorElement>('friendbot');
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-trail]')];
const contract = el<HTMLAnchorElement>('contract');
contract.href = 'https://stellar.expert/explorer/testnet/contract/' + contractId;
el('contract-label').textContent = contractId.slice(0, 4) + '…' + contractId.slice(-4);
contract.title = contractId;

let theme = preference('chirripo-theme', 'dark', 'light');
let player: string | null = null;
let testnet = false;
let pending = false;
let revision = 0;
let lastStats: Awaited<ReturnType<typeof getStats>> | undefined;
let board: Awaited<ReturnType<typeof getBoard>> | undefined;
let boardFailed = false;
let flagDraft: number | undefined;
let confirmedFlag: number | undefined;
let uncertain: { action: TxAction; error: PendingTxError; shownAt: number } | undefined;
// Counts confirmed writes shown on screen, so a recovered older result never overwrites a newer one.
let writesShown = 0;
const recheck = el<HTMLButtonElement>('recheck');
const explorer = el<HTMLAnchorElement>('tx-explorer');
const savedStyle = () => confirmedFlag ?? lastStats?.flag_style ?? 0;
const picker = el<HTMLFieldSetElement>('picker');
const saveFlag = el<HTMLButtonElement>('save-flag');
const flagInputs = flagNames.map((name, style) => {
  const label = document.createElement('label');
  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = 'flag-style';
  radio.value = String(style);
  radio.addEventListener('change', () => { flagDraft = style; syncControls(); });
  const title = document.createElement('span');
  title.dataset.msg = name;
  label.append(radio, flagIcon(style), title);
  el('flag-options').append(label);
  return radio;
});
let summitPreview: ReturnType<typeof setTimeout> | undefined;
let outcome: Turn | undefined;
let message: Message = 'disconnected';
let notices: Message[] = [];
let issueCode: string | undefined;
const txSteps: readonly TxStep[] = ['preparing', 'signature', 'sending', 'confirming'];
const shorten = (address: string) => address.slice(0, 4) + '…' + address.slice(-4);

function updateCopy() {
  document.documentElement.lang = locale;
  document.documentElement.dataset.theme = theme;
  document.title = t('title');
  for (const node of document.querySelectorAll<HTMLElement>('[data-msg]')) node.textContent = t(node.dataset.msg as Message);
  for (const node of document.querySelectorAll<HTMLElement>('[data-label]')) node.setAttribute('aria-label', t(node.dataset.label as Message));
  const themeButton = el<HTMLButtonElement>('theme');
  themeButton.setAttribute('aria-pressed', String(theme === 'dark'));
  themeButton.setAttribute('aria-label', t('dark'));
  themeButton.title = t(theme === 'dark' ? 'light' : 'darkTooltip');
  el('theme-icon').setAttribute('href', theme === 'dark' ? '#i-sun' : '#i-moon');
  showSoundPreference();
  for (const lang of ['es', 'en'] as const) el('lang-' + lang).setAttribute('aria-pressed', String(locale === lang));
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
  if (turn.summit) return t('roll', turn.roll, t('summit', turn.turns, turn.flags, turn.best));
  const name = camps[turn.camp].name;
  const gain = turn.camp - turn.camp_before;
  const event = turn.landslide
    ? (gain < 0 ? t('slideDown', name) : t('slideStay', t(trails[turn.trail].name), name))
    : (gain === 1 ? t('climbOne', name) : t('climbMany', gain, name));
  return t('roll', turn.roll, event);
}

function renderBanner() {
  const tone = outcome ? (outcome.summit ? 'summit' : outcome.landslide ? 'danger' : 'safe')
    : txSteps.some(step => step === message) ? 'signing'
    : message === 'wrongNetwork' || message === 'unconfirmed' || message === 'expired' || message === 'outcomeUnknown' || notices.includes('wrongNetwork') ? 'danger' : 'info';
  const icon = { info: 'info', danger: 'alert', safe: 'check', signing: 'clock', summit: 'flag' }[tone];
  el('banner').dataset.tone = tone;
  showDie(die, outcome?.roll ?? (rolling ? 'rolling' : undefined));
  document.getElementById('banner-icon')!.setAttribute('href', '#i-' + icon);
  const diagnostic = message === 'unconfirmed' && (issueCode === 'FOOTPRINT' || issueCode === 'RESOURCES');
  el('banner-title').textContent = outcome ? describeTurn(outcome) : t(message, issueCode ?? '') + (diagnostic ? ` (${issueCode})` : '');
  el('sighting').hidden = !outcome?.quetzal;
  el('banner-detail').textContent = [
    ...(message === 'disconnected' ? [t('disabled')] : []),
    ...notices.map(key => t(key)),
  ].join(' ');
}

function syncControls() {
  connect.disabled = refresh.disabled = recheck.disabled = pending;
  el('recovery-warning').hidden = !uncertain;
  if (uncertain) explorer.href = 'https://stellar.expert/explorer/testnet/tx/' + encodeURIComponent(uncertain.error.hash);
  connect.classList.toggle('connect', !player);
  const connectLabel = t(player ? 'disconnect' : 'connect');
  connect.setAttribute('aria-label', connectLabel);
  connect.querySelector('.connect-full')!.textContent = connectLabel;
  connect.querySelector('.connect-short')!.textContent = t(player ? 'disconnect' : 'connectShort');
  el('address').hidden = refresh.hidden = !player;
  el('address').classList.toggle('wrong', Boolean(player && !testnet));
  el('address').textContent = player ? shorten(player) : '';
  for (const button of buttons) button.disabled = pending || !player || !testnet;
  picker.disabled = pending || !player || !testnet;
  const selected = flagDraft ?? savedStyle();
  flagInputs.forEach((radio, style) => { radio.checked = style === selected; });
  saveFlag.disabled = picker.disabled || selected === savedStyle();
}

function showStats() {
  const stats = lastStats;
  const altitude = (value: number) => t('altitude', value);
  const camp = camps[stats?.camp ?? 0];
  el('camp').textContent = camp.name;
  el('altitude').textContent = altitude(camp.altitude);
  el('time').textContent = stats?.minutes == null ? t('empty') : t('minutes', stats.minutes);
  el('total').textContent = board == null ? t('empty') : String(board.summits);
  for (const key of ['flags', 'turns', 'best', 'quetzals'] as const) {
    const value = stats?.[key];
    el(key).textContent = value == null || (key === 'best' && value === 0) ? t('empty') : String(value);
  }
  const mapCamp = summitPreview === undefined ? (stats?.camp ?? 0) : 6;
  renderMountain(mapCamp, savedStyle(), altitude,
    t('mapDescription', camps.map(c => `${c.name} (${altitude(c.altitude)})`).join(', '), camps[mapCamp].name, stats?.flags ?? 0));
}

function stopSummitPreview() {
  clearTimeout(summitPreview);
  summitPreview = undefined;
}

function setMessage(next: Message, code?: string) {
  message = next;
  if (next !== 'confirming' && next !== 'pending') rolling = false;
  issueCode = code;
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

function showBoard() {
  const rows = board?.rows ?? [];
  el('board-state').hidden = rows.length > 0;
  el('board-state').textContent = t(board ? 'boardEmpty' : boardFailed ? 'boardFailed' : 'boardLoading');
  el('board-table').hidden = !rows.length;
  el('board-rows').replaceChildren(...rows.slice(0, 10).map((entry, index) => {
    const row = document.createElement('tr');
    row.insertCell().textContent = String(index + 1);
    const climber = row.insertCell();
    const address = document.createElement('span');
    address.textContent = shorten(entry.player);
    climber.append(flagIcon(entry.flag_style), address);
    if (entry.player === player) {
      row.classList.add('current-player');
      const you = document.createElement('strong');
      you.className = 'you';
      you.textContent = t('you');
      climber.append(you);
    }
    for (const value of [entry.best, entry.flags, entry.quetzals]) row.insertCell().textContent = String(value);
    return row;
  }));
}

async function refreshBoard(ticket: number) {
  try {
    const next = await getBoard();
    if (ticket !== revision) return;
    board = next;
    boardFailed = false;
  } catch {
    if (ticket !== revision) return;
    boardFailed = true;
  }
  showStats();
  showBoard();
}

async function refreshData(address: string | null, ticket: number) {
  void refreshBoard(ticket);
  const stats = address ? await getStats(address) : undefined;
  if (ticket !== revision) return;
  if (stats) {
    lastStats = stats;
    if (stats.flag_style === confirmedFlag) confirmedFlag = undefined;
  }
  showStats();
  syncControls();
}

async function refreshPlayer(address: string) {
  const [network, updated] = await Promise.allSettled([onTestnet(), refreshData(address, revision)]);
  testnet = network.status === 'fulfilled' && network.value;
  notices = [];
  if (network.status === 'rejected') notices.push(network.reason instanceof WalletError && network.reason.key === 'walletTimeout'
    ? 'walletTimeout' : 'networkFailed');
  else if (!testnet) notices.push('wrongNetwork');
  if (updated.status === 'rejected') notices.push('statsFailed');
  renderBanner();
}

async function refreshQuietly(initial = false) {
  if (pending || (!initial && document.hidden)) return;
  await refreshData(player, ++revision).catch(() => {});
}

connect.addEventListener('click', () => void busy(async () => {
  install.hidden = friendbot.hidden = true;
  try {
    if (player) {
      await disconnectWallet();
      player = null;
      testnet = false;
      lastStats = undefined;
      flagDraft = confirmedFlag = undefined;
      uncertain = undefined;
      stopSummitPreview();
      showStats();
      showBoard();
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

function showTurn(turn: Turn) {
  rolling = false;
  outcome = turn;
  lastStats = {
    camp: turn.summit ? 0 : turn.camp, minutes: null,
    flags: turn.flags, turns: turn.summit ? 0 : turn.turns, best: turn.best,
    flag_style: savedStyle(), quetzals: turn.quetzals,
  };
  if (turn.summit && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    stopSummitPreview();
    summitPreview = setTimeout(() => { summitPreview = undefined; showStats(); }, 3_200);
  }
  showStats();
  renderBanner();
  if (turn.landslide) sound.play('slide');
  if (turn.summit) sound.play('summit');
  if (turn.quetzal) sound.play('bird');
  try {
    animateMarker(landscape, turn.camp_before, turn.summit ? 6 : turn.camp);
    if (turn.landslide) animateLandslide(landscape, turn.camp_before);
    if (turn.summit) animateSummit(landscape, savedStyle());
    if (turn.quetzal) animateQuetzal(landscape);
  } catch { /* A visual effect must not turn a confirmed result into a transaction error. */ }
}

function confirmFlag(style: number) {
  confirmedFlag = style;
  flagDraft = undefined;
  setMessage('flagSaved');
  showStats();
  syncControls();
}

async function checkAction(action: TxAction, error: PendingTxError, shownAt = writesShown) {
  const isLatest = shownAt === writesShown;
  rolling = action.method === 'play' && !error.restoring;
  setMessage('pending', error.code);
  const result = await recoverAction(error);
  if (result.status === 'UNKNOWN') {
    uncertain = { action, error, shownAt };
    setMessage('outcomeUnknown');
    return;
  }
  if (uncertain?.error.hash === error.hash) uncertain = undefined;
  if (result.status === 'FAILED') {
    const failure = confirmationFailure(result, error.hash);
    setMessage(failure.key, failure.code);
  } else if (result.status === 'EXPIRED') {
    setMessage('transactionExpired');
  } else if (error.restoring) {
    setMessage('restoreConfirmed');
  } else if (action.method === 'set_flag') {
    // Only the latest write may set the local override; the readback decides the rest.
    if (isLatest) { writesShown += 1; confirmFlag(action.style); } else setMessage('flagSaved');
  } else {
    setMessage('transactionConfirmed');
    try { if (isLatest && result.returnValue) { const turn = decodeTurn(result.returnValue); writesShown += 1; showTurn(turn); } }
    catch { console.warn('[chirripo]', 'INVALID_RETURN_VALUE', error.hash.slice(0, 8)); }
  }
  await refreshPlayer(action.player);
}

recheck.addEventListener('click', () => void busy(async () => {
  if (uncertain) await checkAction(uncertain.action, uncertain.error, uncertain.shownAt);
}));

function runAction(makeAction: (player: string) => TxAction) {
  return busy(async () => {
    if (!player || !testnet) return;
    const action = makeAction(player);
    friendbot.hidden = true;
    stopSummitPreview();
    showStats();
    try {
      const onStep = (step: TxStep) => {
        if (action.method === 'play' && step === 'confirming' && !rolling) {
          rolling = true;
          sound.play('dice');
        }
        setMessage(step);
      };
      if (action.method === 'play') {
        sound.play('click');
        const { value: turn } = await act(action, onStep);
        writesShown += 1;
        showTurn(turn);
      } else {
        await act(action, onStep);
        writesShown += 1;
        confirmFlag(action.style);
      }
      await refreshPlayer(action.player);
    } catch (error) {
      if (error instanceof WalletError) {
        console.warn('[chirripo]', error.key);
        if (error instanceof WrongNetworkError) testnet = false;
        setMessage(error.key);
      } else if (error instanceof PendingTxError) {
        await checkAction(action, error);
      } else if (error instanceof TxError) {
        if (error.key === 'unfunded') {
          friendbot.href = 'https://friendbot.stellar.org/?addr=' + encodeURIComponent(action.player);
          friendbot.hidden = false;
        }
        setMessage(error.key, error.code);
      } else {
        setMessage('unconfirmed');
      }
    }
  });
}

for (const button of buttons) button.addEventListener('click', () => void runAction(player => ({
  method: 'play', player, trail: Number(button.dataset.trail),
})));
saveFlag.addEventListener('click', () => {
  const style = flagDraft;
  if (style !== undefined) void runAction(player => ({ method: 'set_flag', player, style }));
});

function renderPreferences() { updateCopy(); syncControls(); showStats(); showBoard(); renderBanner(); }
el('theme').addEventListener('click', () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  remember('chirripo-theme', theme);
  renderPreferences();
});
for (const lang of ['es', 'en'] as const) {
  el('lang-' + lang).addEventListener('click', () => { setLocale(lang); renderPreferences(); });
}
renderPreferences();
void refreshQuietly(true);
setInterval(() => void refreshQuietly(), 30_000);
