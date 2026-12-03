import { averageTurns, dealtCards, describeTurn, isPlayable, startingHand } from './cards.ts';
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
  soundButton.setAttribute('aria-label', soundButton.title);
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
const handDock = el('hand');
const buttons = [...el<HTMLTemplateElement>('card-templates').content.querySelectorAll<HTMLButtonElement>('[data-card]')];
let shownHand = '';
let dealPending = false;
let picked: number | undefined;
let expiryNotice = false;
let noticedExpiry = 0;
let awaitingFallCount = false;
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
  for (const node of document.querySelectorAll<HTMLElement>('[data-label]')) {
    const label = t(node.dataset.label as Message);
    node.setAttribute('aria-label', label);
    if (node.dataset.open) node.title = label;
  }
  const themeButton = el<HTMLButtonElement>('theme');
  themeButton.setAttribute('aria-pressed', String(theme === 'dark'));
  themeButton.setAttribute('aria-label', t('dark'));
  themeButton.title = t(theme === 'dark' ? 'light' : 'darkTooltip');
  el('theme-icon').setAttribute('href', theme === 'dark' ? '#i-sun' : '#i-moon');
  showSoundPreference();
  for (const lang of ['es', 'en'] as const) el('lang-' + lang).setAttribute('aria-pressed', String(locale === lang));
  const rules = [...trails.map(trail => [t(trail.name), trail.gain, t('odds', trail.denominator), t(trail.descends ? 'downRule' : 'stay')]),
    [t('restCard'), '+0', t('noRisk'), t('restEffect')]];
  el('rule-rows').replaceChildren(...rules.map(([name, gain, odds, effect], index) => {
    const button = buttons[index];
    button.querySelector('.trail-name')!.textContent = name;
    const full = index === 3 ? [t('restTurn'), odds, effect]
      : [t(index === 0 ? 'oneLevel' : 'levels', gain), t('cardRisk', odds), effect];
    const compact = index === 3 ? [t('restTurn'), t('noRiskShort'), t('restEffectShort')]
      : [gain, odds, ...(trails[index].descends ? [t('down')] : [])];
    button.setAttribute('aria-label', [name, ...full].join(' · '));
    const lines = (className: string, values: string[]) => {
      const copy = document.createElement('span');
      copy.className = className;
      copy.setAttribute('aria-hidden', 'true');
      copy.replaceChildren(...values.map(value => {
        const span = document.createElement('span');
        span.textContent = value;
        return span;
      }));
      return copy;
    };
    button.querySelector('.trail-mobile')!.replaceChildren(lines('trail-full', full), lines('trail-compact', compact));
    const row = document.createElement('tr');
    const header = document.createElement('th');
    header.scope = 'row';
    header.textContent = name;
    row.append(header);
    for (const value of [gain, odds, effect]) row.insertCell().textContent = value;
    return row;
  }));
}

const currentHand = () => lastStats?.hand ?? startingHand;
function renderHand() {
  const ids = dealtCards(currentHand());
  if (shownHand === ids.join() && !dealPending) return;
  shownHand = ids.join();
  handDock.replaceChildren(...ids.map(id => buttons[id]));
  if (dealPending) {
    handDock.classList.remove('deal');
    void handDock.offsetWidth;
    handDock.classList.add('deal');
    dealPending = false;
  }
}

function renderBanner() {
  const tone = outcome ? (outcome.summit ? 'summit' : outcome.landslide ? 'danger' : 'safe')
    : txSteps.some(step => step === message) ? 'signing'
    : message === 'wrongNetwork' || message === 'unconfirmed' || message === 'expired' || message === 'outcomeUnknown' || notices.includes('wrongNetwork') ? 'danger' : 'info';
  const icon = { info: 'info', danger: 'alert', safe: 'check', signing: 'clock', summit: 'flag' }[tone];
  el('banner').dataset.tone = tone;
  showDie(die, outcome?.roll || (rolling ? 'rolling' : undefined));
  document.getElementById('banner-icon')!.setAttribute('href', '#i-' + (outcome?.rested || (picked === 3 && (message === 'sending' || message === 'confirming' || message === 'pending')) ? 'tent' : icon));
  const diagnostic = message === 'unconfirmed' && (issueCode === 'FOOTPRINT' || issueCode === 'RESOURCES');
  el('banner-title').textContent = outcome ? describeTurn(outcome) : t(message, issueCode ?? '') + (diagnostic ? ` (${issueCode})` : '');
  el('banner').classList.toggle('rested', Boolean(outcome?.rested));
  el('sighting').hidden = !outcome?.quetzal;
  el('banner-detail').textContent = [
    ...(message === 'disconnected' ? [t('disabled')] : []),
    ...(expiryNotice ? [t('fell')] : []),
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
  renderHand();
  for (const [card, button] of buttons.entries()) {
    button.disabled = pending || !player || !testnet || !lastStats || !isPlayable(currentHand(), card);
    button.classList.toggle('picked', pending && picked === card);
  }
  picker.disabled = pending || !player || !testnet;
  const selected = flagDraft ?? savedStyle();
  flagInputs.forEach((radio, style) => { radio.checked = style === selected; });
  saveFlag.disabled = picker.disabled || selected === savedStyle();
}

function showStats() {
  const stats = lastStats;
  const altitude = (value: number) => t('altitude', value);
  const campIndex = stats?.camp ?? 0;
  const camp = camps[campIndex];
  el('camp').textContent = camp.name;
  el('altitude').textContent = altitude(camp.altitude);
  el('time').textContent = stats?.minutes == null ? t('empty') : t('minutes', stats.minutes);
  el('total').textContent = board == null ? t('empty') : String(board.summits);
  for (const key of ['flags', 'turns', 'best', 'quetzals'] as const) {
    const value = stats?.[key];
    el(key).textContent = value == null || (key === 'best' && value === 0) ? t('empty') : String(value);
  }
  for (const key of ['flags', 'best', 'turns_total', 'landslides', 'rests', 'falls', 'quetzals'] as const) {
    const value = stats?.[key];
    el('stat-' + key).textContent = value == null || (key === 'best' && !value) ? t('empty')
      : key === 'best' ? t('turnsCount', String(value)) : String(value);
  }
  el('stat-average').textContent = stats ? averageTurns(stats.turns_total, stats.flags) : t('empty');
  renderMountain(campIndex, savedStyle(), altitude,
    t('mapDescription', camps.map(c => `${c.name} (${altitude(c.altitude)})`).join(', '), camp.name, stats?.flags ?? 0),
    t('summitCamp'));
}

function setMessage(next: Message, code?: string) {
  message = next;
  if (next !== 'sending' && next !== 'confirming' && next !== 'pending') rolling = false;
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
  finally { pending = false; picked = undefined; syncControls(); }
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
    const previous = lastStats;
    if (previous && stats.falls > previous.falls) {
      if (!awaitingFallCount) expiryNotice = true;
      awaitingFallCount = false;
    } else if (previous?.expires_ledger && !stats.expires_ledger && !stats.turns &&
               previous.flags === stats.flags && previous.expires_ledger !== noticedExpiry) {
      expiryNotice = awaitingFallCount = true;
      noticedExpiry = previous.expires_ledger;
    }
    if (expiryNotice) renderBanner();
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
  el<HTMLDialogElement>('panel-wallet').close();
  install.hidden = friendbot.hidden = true;
  try {
    if (player) {
      await disconnectWallet();
      player = null;
      testnet = false;
      lastStats = undefined;
      noticedExpiry = 0;
      awaitingFallCount = false;
      expiryNotice = false;
      flagDraft = confirmedFlag = undefined;
      uncertain = undefined;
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
  el<HTMLDialogElement>('panel-wallet').close();
  if (!player) return;
  friendbot.hidden = true;
  setMessage('consulted');
  await refreshPlayer(player);
}));

function showTurn(turn: Turn) {
  rolling = false;
  outcome = turn;
  dealPending = true;
  lastStats = {
    turns_total: (lastStats?.turns_total ?? 0n) + 1n,
    landslides: (lastStats?.landslides ?? 0n) + BigInt(turn.landslide),
    rests: (lastStats?.rests ?? 0n) + BigInt(turn.rested),
    falls: lastStats?.falls ?? 0n,
    hand: turn.hand, expires_ledger: turn.expires_ledger,
    camp: turn.summit ? 0 : turn.camp, minutes: turn.summit ? null : 60,
    flags: turn.flags, turns: turn.summit ? 0 : turn.turns, best: turn.best,
    flag_style: savedStyle(), quetzals: turn.quetzals,
  };
  showStats();
  renderBanner();
  syncControls();
  if (turn.landslide) sound.play('slide');
  if (turn.summit) sound.play('summit');
  if (turn.quetzal) sound.play('bird');
  try {
    if (!turn.summit) animateMarker(landscape, turn.camp_before, turn.camp);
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
  picked = action.method === 'play' ? action.card : undefined;
  rolling = action.method === 'play' && action.card !== 3 && !error.restoring;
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
    if (action.method === 'play') {
      if (!lastStats || !isPlayable(currentHand(), action.card)) return;
      picked = action.card;
      expiryNotice = false;
      syncControls();
    }
    friendbot.hidden = true;
    showStats();
    try {
      const onStep = (step: TxStep) => {
        if (action.method === 'play' && action.card !== 3 && (step === 'sending' || step === 'confirming') && !rolling) {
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
        if (error.key === 'cardNotInHand') await refreshPlayer(action.player);
      } else {
        setMessage('unconfirmed');
      }
    }
  });
}

for (const [card, button] of buttons.entries()) button.addEventListener('click', () => {
  if (!button.disabled && isPlayable(currentHand(), card)) void runAction(player => ({ method: 'play', player, card }));
});
saveFlag.addEventListener('click', () => {
  const style = flagDraft;
  if (style !== undefined) {
    el<HTMLDialogElement>('panel-flag').close();
    void runAction(player => ({ method: 'set_flag', player, style }));
  }
});

for (const opener of document.querySelectorAll<HTMLButtonElement>('[data-open]')) {
  const panel = el<HTMLDialogElement>('panel-' + opener.dataset.open);
  const close = panel.querySelector<HTMLButtonElement>('[data-close]')!;
  opener.addEventListener('click', () => panel.showModal());
  close.addEventListener('click', () => panel.close());
  panel.addEventListener('close', () => {
    // Native modal close restores focus synchronously. Only supply a fallback
    // when nothing took focus; a queued close event must not steal it back.
    if (document.activeElement === document.body) opener.focus();
  });
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const controls = [...panel.querySelectorAll<HTMLElement>('button, input, a[href]')]
      .filter(control => !control.matches(':disabled, [hidden]') && control.getClientRects().length &&
        (!control.matches('input[type=radio]') || (control as HTMLInputElement).checked));
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
}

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
