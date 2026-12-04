import { catalogueCards, detailCopy, isRare, type CardEntry, type CardFilter } from './catalogue.ts';
import { averageTurns, cardCopy, cardFace, describeTurn, isPlayable, isTrail, riskPercent, selectionSummary, turnCues } from './cards.ts';
import './style.css';
import { HandSelection } from './selection.ts';
import { campAtStep, SUMMIT_STEP, validateNick } from './route.ts';
import type { Turn } from './bindings/src/index.js';
import { contractId } from './config.ts';
import { act, decodeTurn, getStats, getBoard, getRankingSightings, recoverAction } from './game.ts';
import { flagIcon, flagNames } from './flags.ts';
import { confirmationFailure, PendingTxError, TxError, type TxAction, type TxStep } from './tx.ts';
import { camps, locale, preference, remember, t, setLocale, trails } from './i18n.ts';
import type { Message } from './i18n.ts';
import { artUrl } from './assets.ts';
import { initialScreen, navigate, type Destination } from './screens.ts';
import { rankingView } from './ranking.ts';
import { renderMountain } from './mountain.ts';
import { setupMilestonePanel } from './milestone-panel.ts';
import { animateMarker, animateLandslide, animateSummit, animateQuetzal, showDie } from './effects.ts';
import { shouldReduceMotion } from './preferences.ts';
import { createSound } from './sound.ts';
import { newSim, simAbandon, simPlay, SimRejected, simStats, type SimState } from './sim.ts';
import { connectWallet, disconnectWallet, onTestnet, WalletError, WrongNetworkError } from './wallet.ts';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const { render: renderMilestones, show: showMilestone } = setupMilestonePanel(value => t('altitude', value));
const sound = createSound();
const soundButton = el<HTMLButtonElement>('sound');
const landscape = document.querySelector<SVGSVGElement>('#landscape')!;
const die = document.querySelector<SVGElement>('#die')!;
let rolling = false;
function showSoundPreference() {
  soundButton.setAttribute('aria-pressed', String(sound.enabled));
  soundButton.textContent = t(sound.enabled ? 'optionOn' : 'optionOff');
}
soundButton.addEventListener('click', () => { sound.toggle(); showSoundPreference(); });
document.addEventListener('click', event => {
  if (event.isTrusted && !soundButton.contains(event.target as Node)) sound.unlock();
}, { capture: true });

const headerWallet = el<HTMLButtonElement>('header-wallet');
const intro = el('intro');
const introConnect = el<HTMLButtonElement>('intro-connect');
const game = document.querySelector<HTMLElement>('.game')!;
for (const art of ['hero', 'cover'] as const) {
  game.style.setProperty(`--${art}-art`, `url("${artUrl(art)}")`);
}
const introPlay = el<HTMLButtonElement>('intro-play');
const introPlayLabel = introPlay.querySelector('span')!;
const tabs = [...document.querySelectorAll<HTMLButtonElement>('.menu [data-destination]')];
const screens = { home: 'intro', cards: 'catalogue', ranking: 'panel-ranking', profile: 'panel-statistics', guide: 'panel-help' } as const;
let sim: SimState | undefined;
let screen = initialScreen;
let rankingOrigin: HTMLElement | undefined;

function showScreen(destination: Destination) {
  screen = navigate(screen, destination);
  for (const [key, id] of Object.entries(screens)) el(id).hidden = screen !== key;
  game.classList.toggle('show-intro', screen !== 'game');
  el('ranking-back').hidden = !rankingOrigin;
  for (const tab of tabs) {
    if (tab.dataset.destination === screen) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
}
for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-destination]')) {
  button.addEventListener('click', () => {
    const destination = button.dataset.destination as Destination;
    rankingOrigin = destination === 'ranking' && intro.contains(button) ? button : undefined;
    showScreen(destination);
    if (destination === 'game') el('game-title').focus();
    else if (destination !== 'home' && !tabs.includes(button)) {
      el(screens[destination]).querySelector<HTMLElement>('h2')?.focus();
    }
  });
}
el('ranking-back').addEventListener('click', () => {
  const origin = rankingOrigin;
  rankingOrigin = undefined;
  showScreen('home');
  origin?.focus();
});
for (const img of document.querySelectorAll<HTMLImageElement>('[data-expedition-art]')) {
  img.src = artUrl(img.dataset.expeditionArt as Parameters<typeof artUrl>[0]);
}
introPlay.addEventListener('click', () => { showScreen('game'); el('game-title').focus(); });
showScreen(screen);
const refresh = el<HTMLButtonElement>('refresh');
const install = el<HTMLAnchorElement>('install');
const installNotice = el('wallet-install-notice');
el('dismiss-wallet-install').addEventListener('click', () => {
  installNotice.hidden = install.hidden = true;
  el('intro-status').textContent = '';
  headerWallet.focus();
});
const friendbot = el<HTMLAnchorElement>('friendbot');
const handDock = el('hand');
const buttons = [...el<HTMLTemplateElement>('card-templates').content.querySelectorAll<HTMLButtonElement>('[data-card]')];
let inspectedCard: CardEntry | undefined;
let inspectHand = false;
const cardArt = (entry: CardEntry, kind: 'card' | 'scene' = 'card') =>
  artUrl(entry === 'back' ? 'card-back' : `${kind}-${entry}` as Parameters<typeof artUrl>[0]);
const catalogueButtons = catalogueCards('all').map(entry => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'shelf-card';
  button.dataset.open = 'card';
  button.dataset.type = String(entry);
  button.setAttribute('aria-haspopup', 'dialog');
  if (entry !== 'back' && isRare(entry)) button.classList.add('rare');
  button.style.setProperty('--card-art', `url("${cardArt(entry)}")`);
  button.addEventListener('click', () => {
    inspectHand = false;
    inspectedCard = entry;
    showCardDetail();
  });
  const shelf = document.createElement('div');
  shelf.className = 'catalogue-shelf';
  shelf.append(button);
  el('catalogue-cards').append(shelf);
  return { entry, button, shelf };
});
const filterButtons = [...document.querySelectorAll<HTMLButtonElement>('#catalogue [data-filter]')];
for (const filter of filterButtons) filter.addEventListener('click', () => {
  const entries = catalogueCards(filter.dataset.filter as CardFilter);
  for (const { entry, shelf } of catalogueButtons) shelf.hidden = !entries.includes(entry);
  for (const button of filterButtons) button.setAttribute('aria-pressed', String(button === filter));
});
const selection = new HandSelection();
const playCard = el<HTMLButtonElement>('play-card');
const detailCard = el<HTMLButtonElement>('detail-card');
const cardSlots = buttons.map((button, id) => {
  button.dataset.type = String(id);
  button.style.setProperty('--card-art', `url("${cardArt(id)}")`);
  const slot = document.createElement('div');
  slot.className = 'card-slot';
  const back = document.createElement('div');
  back.className = 'card-back';
  back.setAttribute('aria-hidden', 'true');
  back.style.setProperty('--card-art', `url("${cardArt('back')}")`);
  slot.append(button, back);
  // A tap during the flip selects the card just like a tap on the front.
  back.addEventListener('click', () => button.click());
  return slot;
});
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
let motionPreference = preference('chirripo-motion', 'system', 'reduce');
const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
const motionButton = el<HTMLButtonElement>('motion');
function showMotionPreference() {
  const reduced = shouldReduceMotion(systemMotion.matches, motionPreference === 'reduce');
  document.documentElement.dataset.motion = reduced ? 'reduce' : 'system';
  motionButton.setAttribute('aria-pressed', String(reduced));
  motionButton.textContent = t(reduced ? 'optionOn' : 'optionOff');
  motionButton.disabled = systemMotion.matches;
  el('motion-help').textContent = t(systemMotion.matches ? 'motionSystem' : 'motionHelp');
}
systemMotion.addEventListener('change', showMotionPreference);
motionButton.addEventListener('click', () => {
  motionPreference = motionPreference === 'system' ? 'reduce' : 'system';
  remember('chirripo-motion', motionPreference);
  showMotionPreference();
});
let player: string | null = null;
let testnet = false;
let pending = false;
let revision = 0;
let handVerified = false;
let confirmedPlayRev = 0n;
let climbStart: { birds: number; shinies: number } | undefined;
let summitSummary: { turn: Turn; record: boolean; birds?: number; shinies?: number } | undefined;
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
const nickInput = el<HTMLInputElement>('nick');
const saveNick = el<HTMLButtonElement>('save-nick');
const editNick = el<HTMLButtonElement>('edit-nick');
const nickPanel = el<HTMLDialogElement>('panel-nick');
const removeNick = el<HTMLButtonElement>('remove-nick');
const confirmRemoveNick = el<HTMLButtonElement>('confirm-remove-nick');
const removeNickPanel = el<HTMLDialogElement>('panel-remove-nick');
const nickForm = el<HTMLFormElement>('nick-form');
let nickEdited = false;
let confirmedNick: string | undefined;
const savedNick = () => confirmedNick ?? lastStats?.nick ?? '';
function syncNickEditor() {
  editNick.hidden = !player || Boolean(sim);
  nickInput.disabled = pending || editNick.hidden || !testnet || !lastStats;
  if (!nickEdited) nickInput.value = savedNick();
  const draft = nickInput.value;
  const length = draft.replace(/^ +| +$/g, '').length;
  const validNick = validateNick(draft);
  const invalid = nickEdited && validNick === null;
  const hint = !invalid ? 'nickRules' : /[^A-Za-z0-9 _-]/.test(draft) ? 'invalidNick' : length < 3 ? 'nickShort' : 'nickLong';
  const feedback = el('nick-hint');
  if (feedback.textContent !== t(hint)) feedback.textContent = t(hint);
  el('nick-count').textContent = `${length}/16`;
  nickInput.setAttribute('aria-invalid', String(invalid));
  saveNick.disabled = nickInput.disabled || validNick === null || validNick === savedNick();
  removeNick.hidden = !savedNick();
  confirmRemoveNick.disabled = removeNick.disabled = nickInput.disabled || removeNick.hidden || Boolean(uncertain);
}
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
let profileStatus: 'nick-status' | 'flag-status' | undefined;
function setActionStatusTarget(method?: TxAction['method']) {
  profileStatus = method === 'set_nick' || method === 'clear_nick' ? 'nick-status' : method === 'set_flag' ? 'flag-status' : undefined;
  for (const id of ['nick-status', 'flag-status']) {
    if (id !== profileStatus) el(id).hidden = true;
  }
}
let notices: Message[] = [];
let issueCode: string | undefined;
const txSteps: readonly TxStep[] = ['preparing', 'signature', 'sending', 'confirming'];
const statusIcons = { info: 'info', danger: 'alert', safe: 'check', signing: 'clock', summit: 'flag' };
const shorten = (address: string) => address.slice(0, 4) + '…' + address.slice(-4);

function updateCopy() {
  document.documentElement.lang = locale;
  document.documentElement.dataset.theme = theme;
  document.title = t('title');
  for (const node of document.querySelectorAll<HTMLElement>('[data-msg]')) node.textContent = t(node.dataset.msg as Message);
  for (const node of document.querySelectorAll<HTMLElement>('[data-label]')) {
    const label = t(node.dataset.label as Message);
    node.setAttribute('aria-label', label);
    if (node.dataset.open || node.matches('#board-table th')) node.title = label;
  }
  for (const choice of ['dark', 'light'] as const) {
    el('theme-' + choice).setAttribute('aria-pressed', String(theme === choice));
  }
  showSoundPreference();
  showMotionPreference();
  for (const lang of ['es', 'en'] as const) el('lang-' + lang).setAttribute('aria-pressed', String(locale === lang));
  el('rule-rows').replaceChildren(...trails.map((trail, id) => {
    const row = document.createElement('tr');
    const header = document.createElement('th');
    header.scope = 'row';
    header.textContent = t(trail.name);
    row.append(header);
    for (const value of [t(trail.gain === '+1' ? 'oneStep' : 'steps', trail.gain), t('riskPercent', riskPercent(id)), t(trail.descends ? 'downRule' : 'stay')]) row.insertCell().textContent = value;
    return row;
  }));
}

const deck = catalogueCards('all').filter((entry): entry is number => entry !== 'back');
for (const [id, direction] of [['previous-card', -1], ['next-card', 1]] as const) {
  el(id).addEventListener('click', () => {
    if (typeof inspectedCard !== 'number') return;
    inspectedCard = deck[(deck.indexOf(inspectedCard) + direction + deck.length) % deck.length];
    showCardDetail();
  });
}

function showCardDetail() {
  if (inspectedCard === undefined) return;
  const copy = detailCopy(inspectedCard, inspectHand && lastStats?.guide, inspectHand ? lastStats?.bootsRemaining : 0);
  const image = el<HTMLImageElement>('card-scene');
  image.classList.toggle('shared-back', inspectedCard === 'back');
  image.src = cardArt(inspectedCard, 'scene');
  const front = el('detail-front');
  front.hidden = inspectedCard === 'back';
  el('card-position').parentElement!.hidden = inspectedCard === 'back';
  if (typeof inspectedCard === 'number') {
    front.dataset.type = String(inspectedCard);
    front.style.setProperty('--card-art', `url("${cardArt(inspectedCard)}")`);
    renderFace(front, inspectedCard, inspectHand && lastStats?.guide, inspectHand ? lastStats?.bootsRemaining : 0);
    el('card-position').textContent = t('cardPosition', deck.indexOf(inspectedCard) + 1, deck.length);
  }
  el('title-card').textContent = copy.name;
  el('card-description').textContent = copy.detail;
  const rules = inspectedCard === 'back' ? undefined : cardCopy(inspectedCard, inspectHand && lastStats?.guide, inspectHand ? lastStats?.bootsRemaining : 0);
  const type = el('card-type');
  type.textContent = rules?.type ?? '';
  type.hidden = !rules;
  const values = [...(rules?.context ?? []), copy.frequency, copy.notInitial].filter(Boolean);
  el('card-values').hidden = !values.length;
  el('card-values').replaceChildren(...values.map(value => {
    const item = document.createElement('li');
    item.textContent = value;
    return item;
  }));
}

function renderFace(face: HTMLElement, id: number, guide = false, boots = 0) {
  const copy = cardFace(id, guide, boots);
  const span = (className: string, value = '') => {
    const node = document.createElement('span');
    node.className = className;
    node.textContent = value;
    return node;
  };
  const art = span('trail-art');
  // The painted medallion shows the type; the name stays in the accessible label only.
  const type = t(isTrail(id) ? 'filterTrails' : 'filterSupport');
  const selected = span('face-check', '✓');
  selected.setAttribute('aria-hidden', 'true');
  const effects = span('face-effects');
  if (copy.boosted) effects.append(span('face-chip', t('bootsLabel')));
  if (copy.protected) effects.append(span('face-chip', t('guideLabel')));
  art.append(selected, effects);
  const plate = span('face-copy');
  const lines = span('trail-mobile');
  copy.lines.forEach((value, index) => {
    const highlight = index === 0 && copy.boosted || index === 1 && copy.protected;
    lines.append(span(['card-gain', 'card-risk', 'card-cost'][index] + (highlight ? ' card-highlight' : ''), value));
  });
  plate.append(span('trail-name', copy.name), lines);
  face.replaceChildren(art, plate);
  face.setAttribute('aria-label', [type, copy.name, ...copy.lines.map((line, index) =>
    index === 0 && copy.boosted ? t('bootsBoost', line) : line),
    ...Array.from(effects.children, chip => chip.textContent)].join(' · '));
}

function showCardCopy() {
  for (const [id, button] of buttons.entries()) renderFace(button, id, lastStats?.guide, lastStats?.bootsRemaining);
  for (const { entry, button } of catalogueButtons) {
    if (entry !== 'back') renderFace(button, entry);
    else button.setAttribute('aria-label', t('cardBack'));
  }
  showCardDetail();
}

// A disabled placeholder only; never use it as the connected player's opening hand.
const currentHand = () => lastStats?.hand ?? [0, 1, 2];
function renderHand() {
  const faceDown = !player || !lastStats;
  const ids = faceDown ? [0, 1, 2] : currentHand();
  const slots = ids.map(id => cardSlots[id]);
  handDock.dataset.faceDown = String(faceDown);
  for (const slot of slots) {
    const back = slot.children[1];
    back.setAttribute('aria-hidden', String(!faceDown));
    back.setAttribute('role', 'img');
    back.setAttribute('aria-label', t(player ? 'cardBack' : 'guestCardBack'));
  }
  const key = faceDown ? 'backs' : ids.join();
  if (shownHand === key && !dealPending) return;
  shownHand = key;
  handDock.replaceChildren(...slots);
  if (faceDown) handDock.classList.remove('deal');
  if (dealPending) {
    handDock.classList.remove('deal');
    void handDock.offsetWidth;
    // Under reduced motion no animation ends, so never leave the class behind.
    if (!faceDown && document.documentElement.dataset.motion !== 'reduce') handDock.classList.add('deal');
    dealPending = false;
  }
}
// End the reveal once its last animation finishes, so later focus or hover changes cannot replay it.
handDock.addEventListener('animationend', event => {
  if ((event.target as Element).matches('.card-slot:last-child .card-back')) handDock.classList.remove('deal');
});

function renderBanner() {
  const tone = outcome ? (outcome.summit ? 'summit' : outcome.landslide ? 'danger' : 'safe')
    : txSteps.some(step => step === message) ? 'signing'
    : message === 'staleTurn' || message === 'wrongNetwork' || message === 'unconfirmed' || message === 'expired' || message === 'outcomeUnknown' || notices.includes('wrongNetwork') ? 'danger' : 'info';
  const icon = statusIcons[tone];
  el('banner').dataset.tone = tone;
  showDie(die, outcome?.roll || (rolling ? 'rolling' : undefined));
  document.getElementById('banner-icon')!.setAttribute('href', '#i-' + (outcome?.rested || (picked === 3 && (message === 'sending' || message === 'confirming' || message === 'pending')) ? 'tent' : icon));
  const diagnostic = message === 'unconfirmed' && (issueCode === 'FOOTPRINT' || issueCode === 'RESOURCES');
  const title = outcome ? describeTurn(outcome) : t(message, issueCode ?? '') + (diagnostic ? ` (${issueCode})` : '');
  el('banner-title').textContent = title;
  if (profileStatus) {
    const status = el(profileStatus);
    const sending = message === 'sending' || message === 'confirming';
    const progress = txSteps.some(step => step === message);
    const success = message === 'flagSaved' || message === 'nickSaved' || message === 'nickRemoved' || message === 'restoreConfirmed';
    const statusTone = progress ? 'signing' : success ? 'safe' : message === 'pending' ? 'info' : 'danger';
    const summary = progress || (success && message !== 'restoreConfirmed') ? title
      : success ? t('transactionConfirmed') : message === 'pending' ? t('profileChecking') : t('profileSaveFailed');
    status.hidden = false;
    status.dataset.tone = statusTone;
    status.dataset.rolling = String(sending);
    el(profileStatus + '-icon').setAttribute('href', '#i-' + (sending ? 'die' : statusIcons[statusTone]));
    const update = (part: string, copy: string) => {
      const node = el(profileStatus + part);
      if (node.textContent !== copy) node.textContent = copy;
    };
    update('-title', summary);
    update('-detail', [...(summary !== title ? [title] : []), ...notices.map(key => t(key))].join(' '));
  }
  el('banner').classList.toggle('rested', Boolean(outcome?.rested));
  el('sighting').hidden = !outcome?.quetzal;
  el('sighting').classList.toggle('shiny', Boolean(outcome?.shiny));
  el('sighting-text').textContent = t(outcome?.shiny ? 'shinySighting' : 'sighting');
  el('intro-status').textContent = !player && message !== 'disconnected' && (message !== 'missing' || !install.hidden) ? title : '';
  el('banner-detail').textContent = [
    ...(message === 'disconnected' ? [t('disabled')] : []),
    ...(expiryNotice ? [t('fell')] : []),
    ...notices.map(key => t(key)),
  ].join(' ');
}

function syncControls() {
  const trial = Boolean(sim);
  el('trial-notice').hidden = !trial;
  el('trial-ranking-note').hidden = !trial;
  const walletAction = player ? 'disconnect' : 'connectShort';
  headerWallet.setAttribute('aria-haspopup', player ? 'false' : 'dialog');
  const walletLabel = headerWallet.querySelector('span')!;
  walletLabel.textContent = t(walletAction);
  walletLabel.dataset.msg = walletAction;
  headerWallet.setAttribute('aria-label', walletLabel.textContent);
  headerWallet.querySelector('use')!.setAttribute('href', player ? '#i-power' : '#i-wallet');
  headerWallet.classList.toggle('disconnect', Boolean(player));
  el('wallet-details').hidden = !player || trial;
  el('abandon').hidden = !player;
  introConnect.hidden = Boolean(player);
  introPlay.hidden = !player;
  introPlayLabel.textContent = t(lastStats?.expires_ledger ? 'resumeClimb' : 'heroPlay');
  el('expedition-connect-note').hidden = Boolean(player) && !trial;
  introConnect.disabled = headerWallet.disabled = refresh.disabled = recheck.disabled = pending;
  el('recovery-warning').hidden = !uncertain;
  if (uncertain) explorer.href = 'https://stellar.expert/explorer/testnet/tx/' + encodeURIComponent(uncertain.error.hash);
  el('address').hidden = refresh.hidden = !player || trial;
  el('address').classList.toggle('wrong', Boolean(player && !testnet));
  el('address').textContent = player && !trial ? shorten(player) : '';
  renderHand();
  selection.update(currentHand(), handVerified ? lastStats?.rev : undefined);
  el<HTMLButtonElement>('abandon').disabled = el<HTMLButtonElement>('confirm-abandon').disabled =
    pending || !player || !testnet || !handVerified || !lastStats?.expires_ledger;
  el<HTMLButtonElement>('next-climb').disabled = pending;
  for (const [card, button] of buttons.entries()) {
    button.disabled = pending || !player || !testnet || !handVerified || !lastStats || !isPlayable(currentHand(), card);
    button.classList.toggle('picked', pending && picked === card);
  }
  showSelection();
  syncNickEditor();
  picker.disabled = pending || !player || trial || !testnet;
  const selected = flagDraft ?? savedStyle();
  flagInputs.forEach((radio, style) => { radio.checked = style === selected; });
  saveFlag.disabled = picker.disabled || selected === savedStyle();
}

function showSelection() {
  const card = selection.card;
  for (const [id, button] of buttons.entries()) button.setAttribute('aria-pressed', String(id === card));
  playCard.disabled = !selection.canPlay(playBlocked());
  detailCard.disabled = card === undefined || pending;
  const summary = card === undefined ? '' : selectionSummary(card, lastStats?.guide, lastStats?.bootsRemaining);
  if (el('selection-summary').textContent !== summary) el('selection-summary').textContent = summary;
}

function playBlocked() { return pending || !player || !testnet || !handVerified || Boolean(uncertain); }

function showStats() {
  const stats = lastStats;
  const altitude = (value: number) => t('altitude', value);
  const celebrating = Boolean(outcome?.summit && el<HTMLDialogElement>('panel-summit').open);
  const step = celebrating ? SUMMIT_STEP : stats?.camp ?? 0;
  const campIndex = campAtStep(step);
  el('step-count').textContent = t('stepCount', step, SUMMIT_STEP);
  const remaining = stats?.bootsRemaining ?? 0;
  for (const [id, label] of [
    ['guide', t(stats?.guide ? 'guideActive' : 'guideInactive')],
    ['boots', !remaining ? t('bootsInactive') : remaining === 1 ? t('bootsActiveOne') : t('bootsActive', remaining)],
    ['erased', t(stats?.erased ? 'eraseUsed' : 'eraseReady')],
    ['shiny', t('shinies') + ': ' + (stats?.shinies ?? '—')],
  ]) {
    const indicator = el('bonus-' + id);
    indicator.textContent = id === 'boots' && remaining ? t('bootsCompact', remaining) : label;
    indicator.parentElement!.setAttribute('aria-label', label);
    indicator.parentElement!.title = label;
  }
  for (const [id, active] of [['guide', stats?.guide], ['boots', remaining], ['erased', stats?.erased]] as const) {
    el('bonus-' + id).parentElement!.hidden = !active;
  }
  el('bonus-none').hidden = Boolean(stats?.guide || remaining || stats?.erased);
  showCardCopy();
  showSelection();
  const camp = camps[campIndex];
  el('camp').textContent = camp.name;
  el('towards').hidden = step % 2 === 0;
  el('towards').textContent = step % 2 ? ` · ${t('towards', camps[campIndex + 1].name)}` : '';
  const profileStats = sim ? undefined : stats;
  el('profile-identity').hidden = !player || Boolean(sim);
  el('profile-name').textContent = player && !sim ? savedNick() || shorten(player) : '';
  el('profile-banner').replaceChildren(...(profileStats || confirmedFlag !== undefined ? [flagIcon(savedStyle())] : []));
  el('altitude').textContent = altitude(camp.altitude);
  el('time').textContent = sim || stats?.minutes == null ? t('empty') : t('minutes', stats.minutes);
  el('total').textContent = board == null ? t('empty') : String(board.summits);
  for (const key of ['flags', 'turns', 'best', 'quetzals'] as const) {
    const value = stats?.[key];
    el(key).textContent = value == null || (key === 'best' && value === 0) ? t('empty') : String(value);
  }
  for (const key of ['flags', 'best', 'turns_total', 'landslides', 'rests', 'falls', 'quetzals', 'shinies', 'guides', 'erases', 'boots'] as const) {
    const value = profileStats?.[key];
    el('stat-' + key).textContent = value == null || (key === 'best' && !value) ? t('empty')
      : key === 'best' ? t('turnsCount', String(value)) : String(value);
  }
  el('stat-average').textContent = profileStats ? averageTurns(profileStats.turns_total, profileStats.flags) : t('empty');
  renderMilestones(step);
  renderMountain(step, savedStyle(),
    t('mapDescription', camps.map(c => `${c.name} (${altitude(c.altitude)})`).join(', '), `${camp.name} · ${t('stepCount', step, SUMMIT_STEP)}`, stats?.flags ?? 0), camps.map(place => place.name), index => {
      showMilestone(index);
      el<HTMLDialogElement>('panel-milestone').showModal();
    });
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

let rankingSightings: Awaited<ReturnType<typeof getRankingSightings>> = new Map();

function showBoard() {
  const { rows, status, champion } = rankingView(board?.rows, boardFailed);
  el('board-state').hidden = !status;
  el('board-state').textContent = status ? t(status) : '';
  el('board-table').hidden = !rows.length;
  el('champion').hidden = !champion;
  if (champion) {
    const address = shorten(champion.player);
    el('champion-name').textContent = champion.nick || address;
    el('champion-address').textContent = champion.nick ? address : '';
    el('champion-banner').replaceChildren(flagIcon(champion.flag_style));
    el('champion-score').textContent = t('championScore', champion.best, champion.flags);
    const sightings = rankingSightings.get(champion.player);
    el('champion-total').textContent = String(champion.quetzals);
    el('champion-normal').textContent = String(sightings?.normal ?? '—');
    el('champion-shiny').textContent = String(sightings?.shiny ?? '—');
  }
  el('board-rows').replaceChildren(...rows.map((entry, index) => {
    const row = document.createElement('tr');
    const badge = document.createElement('span');
    badge.className = 'rank-badge';
    badge.textContent = String(index + 1);
    row.insertCell().append(badge);
    const climber = row.insertCell();
    const identity = document.createElement('div');
    identity.className = 'leader-identity';
    const address = document.createElement('span');
    address.textContent = shorten(entry.player);
    climber.append(flagIcon(entry.flag_style));
    if (entry.nick) {
      const nick = document.createElement('strong');
      nick.className = 'leader-nick';
      nick.textContent = entry.nick;
      nick.title = entry.nick;
      identity.append(nick);
    }
    identity.append(address);
    climber.append(identity);
    if (entry.player === player) {
      row.classList.add('current-player');
      const you = document.createElement('strong');
      you.className = 'you';
      you.textContent = t('you');
      climber.append(you);
    }
    const sightings = rankingSightings.get(entry.player);
    for (const value of [entry.best, entry.flags, entry.quetzals, sightings?.normal, sightings?.shiny]) {
      row.insertCell().textContent = String(value ?? '—');
    }
    return row;
  }));
}

async function refreshBoard(ticket: number) {
  try {
    const next = await getBoard();
    if (ticket !== revision) return;
    board = next;
    rankingSightings = new Map();
    boardFailed = false;
    void getRankingSightings(next.rows).then(sightings => {
      if (ticket !== revision || board !== next) return;
      rankingSightings = sightings;
      showBoard();
    });
  } catch {
    if (ticket !== revision) return;
    boardFailed = true;
  }
  showStats();
  showBoard();
}

async function refreshData(address: string | null, ticket: number) {
  if (sim) {
    lastStats = simStats(sim);
    handVerified = true;
    if (!sim.active) climbStart = { birds: sim.quetzals, shinies: sim.shinies };
    showStats();
    syncControls();
    return;
  }
  void refreshBoard(ticket);
  const stats = address ? await getStats(address) : undefined;
  if (ticket !== revision) return;
  if (stats) {
    // A current request can still hit an RPC ledger from before the confirmed play.
    // Keep its displayed result and don't verify an older hand.
    if (stats.rev < confirmedPlayRev) throw new Error('Climb read predates confirmed play');
    const previous = lastStats;
    if (!stats.expires_ledger) climbStart = { birds: stats.quetzals, shinies: stats.shinies };
    else if (previous && (stats.rev !== previous.rev || stats.quetzals !== previous.quetzals || stats.shinies !== previous.shinies)) climbStart = undefined;
    handVerified = true;
    if (message === 'abandoned') {
      expiryNotice = awaitingFallCount = false;
    } else if (previous && stats.falls > previous.falls) {
      if (stats.expires_ledger) climbStart = undefined;
      if (!awaitingFallCount) expiryNotice = true;
      awaitingFallCount = false;
    } else if (previous?.expires_ledger && !stats.expires_ledger && !stats.turns &&
               previous.flags === stats.flags && previous.expires_ledger !== noticedExpiry) {
      expiryNotice = awaitingFallCount = true;
      noticedExpiry = previous.expires_ledger;
    }
    if (expiryNotice) renderBanner();
    // A confirmed refresh of the provisional hand must not replay its reveal.
    dealPending ||= !previous || stats.rev !== previous.rev || stats.hand.join() !== previous.hand.join();
    lastStats = stats;
    if (stats.flag_style === confirmedFlag) confirmedFlag = undefined;
    if ((stats.nick ?? '') === confirmedNick) confirmedNick = undefined;
  }
  showStats();
  syncControls();
}

async function refreshPlayer(address: string) {
  if (sim) return refreshData(address, revision);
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

async function toggleWallet(origin: HTMLButtonElement) {
  const fromIntro = origin === introConnect;
  await busy(async () => {
    el<HTMLDialogElement>('panel-wallet').close();
    installNotice.hidden = install.hidden = friendbot.hidden = true;
    setActionStatusTarget();
    const showInstallHint = () => {
      installNotice.dataset.origin = fromIntro ? 'intro' : 'header';
      installNotice.hidden = false;
      install.hidden = !fromIntro;
      setMessage('missing');
    };
    try {
      if (player) {
        const wasTrial = Boolean(sim);
        if (!wasTrial) await disconnectWallet();
        sim = undefined;
        player = null;
        testnet = false;
        lastStats = undefined;
        handVerified = false;
        confirmedPlayRev = 0n;
        climbStart = undefined;
        noticedExpiry = 0;
        awaitingFallCount = false;
        expiryNotice = false;
        flagDraft = confirmedFlag = undefined;
        confirmedNick = undefined;
        nickEdited = false;
        uncertain = undefined;
        showStats();
        showBoard();
        setMessage('disconnected');
        if (wasTrial) summitSummary = undefined;
        return;
      }
      player = await connectWallet();
      if (!player) {
        showInstallHint();
        return;
      }
      setMessage('connected');
      syncControls();
      if (fromIntro && screen === 'home') {
        showScreen('game');
        el('game-title').focus();
      }
      await refreshPlayer(player);
    } catch (error) {
      if (error instanceof WalletError && error.key === 'missing') showInstallHint();
      else setMessage(error instanceof WalletError ? error.key : 'walletFailed');
    }
  });
  if (!player && !intro.hidden && document.activeElement === document.body) introConnect.focus();
}
const connectPanel = el<HTMLDialogElement>('panel-connect');
let connectOrigin = headerWallet;
function openConnect(origin: HTMLButtonElement) {
  connectOrigin = origin;
  origin.focus(); // Native close restores focus to the opener, including on Safari.
  connectPanel.showModal();
}
headerWallet.addEventListener('click', () => {
  if (player) void toggleWallet(headerWallet);
  else openConnect(headerWallet);
});
introConnect.addEventListener('click', () => openConnect(introConnect));
el('connect-varial').addEventListener('click', () => {
  connectPanel.close();
  void toggleWallet(connectOrigin);
});
el('connect-trial').addEventListener('click', () => {
  connectPanel.close();
  void startTrial(connectOrigin === introConnect);
});

function startTrial(fromIntro: boolean) {
  return busy(async () => {
    if (player) return;
    sim = newSim();
    player = 'trial';
    testnet = true;
    dealPending = true;
    installNotice.hidden = install.hidden = friendbot.hidden = true;
    setMessage('choose');
    if (fromIntro && screen === 'home') {
      showScreen('game');
      el('game-title').focus();
    }
    await refreshPlayer(player);
  });
}

refresh.addEventListener('click', () => void busy(async () => {
  el<HTMLDialogElement>('panel-wallet').close();
  if (!player) return;
  friendbot.hidden = true;
  setActionStatusTarget();
  setMessage('consulted');
  await refreshPlayer(player);
}));

function renderSummit() {
  if (!summitSummary) return;
  const { turn, record, birds, shinies } = summitSummary;
  el('summit-turns').textContent = t('summitTurns', t('turnsCount', turn.turns));
  el('summit-flag').replaceChildren(flagIcon(savedStyle()));
  el('summit-altitude').textContent = t('altitude', String(camps[camps.length - 1].altitude).replace(/(?=\d{3}$)/, '\u00a0'));
  el('summit-flag-number').textContent = t('summitFlagReward', turn.flags);
  const regular = birds === undefined || shinies === undefined ? 0 : birds - shinies;
  for (const [id, count, singular, plural] of [
    ['summit-birds', regular, 'summitBird', 'summitBirds'],
    ['summit-shinies', shinies ?? 0, 'summitShiny', 'summitShinies'],
  ] as const) {
    const reward = el(id);
    reward.hidden = reward.parentElement!.hidden = count <= 0;
    reward.textContent = count > 0 ? t(count === 1 ? singular : plural, count) : '';
  }
  el('new-record').hidden = !record;
  el('summit-sighting').hidden = birds !== undefined || !turn.quetzal;
  el('summit-sighting').classList.toggle('shiny', turn.shiny);
  el('summit-sighting').textContent = t(turn.shiny ? 'shinySighting' : 'sighting');
  el('unknown-sightings').hidden = birds !== undefined;
}

function showTurn(turn: Turn, expected: bigint) {
  handVerified = false;
  confirmedPlayRev = expected + 1n;
  const previous = lastStats?.rev === expected ? lastStats : undefined;
  const shinies = (lastStats?.shinies ?? 0) + Number(turn.shiny);
  if (!previous || previous.camp !== turn.camp_before ||
      turn.quetzals !== previous.quetzals + Number(turn.quetzal)) climbStart = undefined;
  if (turn.summit) {
    summitSummary = { turn, record: Boolean(previous && (!previous.best || turn.best < previous.best)),
      birds: climbStart && turn.quetzals - climbStart.birds, shinies: climbStart && shinies - climbStart.shinies };
    summitAction = undefined;
    renderSummit();
    summitPanel.showModal();
  }
  rolling = false;
  outcome = turn;
  dealPending = true;
  const guide = turn.card === 4;
  const erase = turn.card === 5;
  const boots = turn.card === 6;
  const costsTurn = !guide && !erase;
  lastStats = {
    guide: !turn.summit && (guide || (!isTrail(turn.card) && !!lastStats?.guide)),
    erased: !turn.summit && (erase || !!lastStats?.erased),
    bootsRemaining: turn.summit ? 0 : boots ? 3 : Math.max(0, (lastStats?.bootsRemaining ?? 0) - Number(costsTurn)),
    guides: (lastStats?.guides ?? 0n) + BigInt(guide),
    erases: (lastStats?.erases ?? 0n) + BigInt(erase),
    boots: (lastStats?.boots ?? 0n) + BigInt(boots),
    nick: lastStats?.nick ?? null,
    turns_total: (lastStats?.turns_total ?? 0n) + BigInt(costsTurn),
    landslides: (lastStats?.landslides ?? 0n) + BigInt(turn.landslide),
    rests: (lastStats?.rests ?? 0n) + BigInt(turn.rested),
    falls: lastStats?.falls ?? 0n,
    // Provisional display only; no play is enabled until climb() verifies the new hand.
    rev: confirmedPlayRev, shinies,
    hand: turn.hand, expires_ledger: turn.expires_ledger,
    camp: turn.summit ? 0 : turn.camp, minutes: sim || turn.summit ? null : 60,
    flags: turn.flags, turns: turn.summit ? 0 : turn.turns, best: turn.best,
    flag_style: savedStyle(), quetzals: turn.quetzals,
  };
  showStats();
  renderBanner();
  syncControls();
  turnCues(turn).forEach((cue, i) => i ? setTimeout(() => sound.play(cue), 450) : sound.play(cue));
  try {
    if (!turn.summit) animateMarker(landscape, turn.camp_before, turn.camp);
    if (turn.landslide) animateLandslide(landscape, turn.camp_before);
    if (turn.summit) animateSummit(landscape, savedStyle(), el('summit-flag'));
    if (turn.quetzal) animateQuetzal(landscape, turn.shiny);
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
  setActionStatusTarget(action.method);
  picked = action.method === 'play' ? action.card : undefined;
  rolling = action.method === 'play' && isTrail(action.card) && !error.restoring;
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
    if (failure.key === 'staleTurn' || failure.key === 'cardNotInHand') { handVerified = false; climbStart = undefined; }
    setMessage(failure.key, failure.code);
  } else if (result.status === 'EXPIRED') {
    setMessage('transactionExpired');
  } else if (error.restoring) {
    setMessage('restoreConfirmed');
  } else if (action.method === 'set_flag') {
    // Only the latest write may set the local override; the readback decides the rest.
    if (isLatest) { writesShown += 1; confirmFlag(action.style); } else setMessage('flagSaved');
  } else if (action.method === 'set_nick' || action.method === 'clear_nick') {
    if (isLatest) { writesShown += 1; confirmNick(action.method === 'set_nick' ? action.nick : ''); }
    else setMessage(action.method === 'set_nick' ? 'nickSaved' : 'nickRemoved');
  } else if (action.method === 'abandon') {
    if (isLatest) { writesShown += 1; confirmAbandon(); } else setMessage('transactionConfirmed');
  } else {
    setMessage('transactionConfirmed');
    handVerified = false;
    try { if (isLatest && result.returnValue) { const turn = decodeTurn(result.returnValue); writesShown += 1; showTurn(turn, action.expected); } }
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
    if (sim) {
      try {
        if (action.method === 'play') {
          sound.play('click');
          const result = simPlay(sim, action.card, action.expected);
          sim = result.state;
          writesShown += 1;
          showTurn(result.turn, action.expected);
        } else if (action.method === 'abandon') {
          sim = simAbandon(sim);
          dealPending = true;
          confirmAbandon();
        } else return;
      } catch (error) {
        if (!(error instanceof SimRejected)) throw error;
        setMessage(error.code === 'invalidTrail' ? 'cardNotInHand' : error.code);
      }
      await refreshPlayer(player);
      return;
    }
    if (action.method === 'play') {
      if (!lastStats || !isPlayable(currentHand(), action.card)) return;
      picked = action.card;
      expiryNotice = false;
      syncControls();
    }
    setActionStatusTarget(action.method);
    friendbot.hidden = true;
    try {
      const onStep = (step: TxStep) => {
        if (action.method === 'play' && isTrail(action.card) && (step === 'sending' || step === 'confirming') && !rolling) {
          rolling = true;
          sound.play('dice');
        }
        setMessage(step);
      };
      if (action.method === 'play') {
        sound.play('click');
        const { value: turn } = await act(action, onStep);
        writesShown += 1;
        showTurn(turn, action.expected);
      } else {
        await act(action, onStep);
        writesShown += 1;
        if (action.method === 'set_flag') confirmFlag(action.style);
        else if (action.method === 'set_nick' || action.method === 'clear_nick') confirmNick(action.method === 'set_nick' ? action.nick : '');
        else confirmAbandon();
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
        sound.play('error');
        if (error.key === 'staleTurn' || error.key === 'cardNotInHand') {
          handVerified = false;
          climbStart = undefined;
          await refreshPlayer(action.player);
        }
      } else {
        setMessage('unconfirmed');
      }
    }
  });
}

for (const [card, button] of buttons.entries()) button.addEventListener('click', () => {
  if (button.disabled) return;
  selection.select(card);
  showSelection();
});
playCard.addEventListener('click', () => {
  void selection.play(playBlocked(), (card, expected) =>
    runAction(player => ({ method: 'play', player, card, expected }))).finally(showSelection);
});
detailCard.addEventListener('click', () => {
  inspectHand = true;
  inspectedCard = selection.card;
  showCardDetail();
});
function confirmAbandon() {
  handVerified = false;
  climbStart = undefined;
  expiryNotice = awaitingFallCount = false;
  setMessage('abandoned');
  sound.play('abandon');
}
el('confirm-abandon').addEventListener('click', () => {
  if (el<HTMLButtonElement>('confirm-abandon').disabled) return;
  el<HTMLDialogElement>('panel-abandon').close();
  void runAction(player => ({ method: 'abandon', player }));
});
const summitPanel = el<HTMLDialogElement>('panel-summit');
let summitAction: 'game' | 'ranking' | undefined;
summitPanel.addEventListener('close', () => {
  if (summitPanel.open) return;
  showStats();
  if (!summitAction) {
    setMessage('choose');
    showScreen('home');
    el('intro-title').focus();
  }
});
el('next-climb').addEventListener('click', () => {
  summitAction = 'game';
  summitPanel.close();
  showScreen('game');
  setMessage('choose');
  showStats();
  handDock.focus();
});
el('summit-ranking').addEventListener('click', () => {
  summitAction = 'ranking';
  summitPanel.close();
  rankingOrigin = undefined;
  showScreen('ranking');
  el('title-ranking').focus();
});

saveFlag.addEventListener('click', () => {
  const style = flagDraft;
  if (style !== undefined && !saveFlag.disabled) void runAction(player => ({ method: 'set_flag', player, style }));
});

function confirmNick(nick: string) {
  confirmedNick = nick;
  nickEdited = false;
  setMessage(nick ? 'nickSaved' : 'nickRemoved');
  showStats();
  syncControls();
}

nickInput.addEventListener('input', () => {
  nickEdited = true;
  syncNickEditor();
});
editNick.addEventListener('click', () => {
  if (editNick.hidden || nickPanel.open) return;
  nickEdited = false;
  syncNickEditor();
  editNick.focus(); // Native close restores focus to this button, including on Safari.
  nickPanel.showModal();
});
el('cancel-nick').addEventListener('click', () => nickPanel.close());
nickPanel.addEventListener('close', () => {
  if (nickPanel.open) return; // A queued close event must not reset a reopened editor.
  nickEdited = false;
  syncNickEditor();
});
nickForm.addEventListener('submit', event => {
  event.preventDefault();
  const nick = validateNick(nickInput.value);
  if (!nickPanel.open || saveNick.disabled || nick === null || nick === savedNick()) return;
  nickPanel.close();
  void runAction(player => ({ method: 'set_nick', player, nick }));
});

removeNick.addEventListener('click', () => {
  if (!nickPanel.open || removeNick.disabled) return;
  nickPanel.close();
  editNick.focus();
  removeNickPanel.showModal();
});
confirmRemoveNick.addEventListener('click', () => {
  if (!removeNickPanel.open || confirmRemoveNick.disabled) return;
  removeNickPanel.close();
  void runAction(player => ({ method: 'clear_nick', player }));
});

for (const panel of document.querySelectorAll<HTMLDialogElement>('dialog')) {
  const openers = [...document.querySelectorAll<HTMLButtonElement>(`[data-open="${panel.id.slice('panel-'.length)}"]`)];
  const closers = panel.querySelectorAll<HTMLButtonElement>('[data-close]');
  let lastOpener: HTMLButtonElement | undefined;
  for (const opener of openers) opener.addEventListener('click', () => {
    const parent = opener.closest('dialog');
    if (parent) {
      parent.close();
      lastOpener = document.activeElement instanceof HTMLButtonElement ? document.activeElement : undefined;
    } else lastOpener = opener;
    panel.showModal();
  });
  for (const close of closers) close.addEventListener('click', () => panel.close());
  // A click on the backdrop lands on the dialog itself, outside its box: close like ×.
  panel.addEventListener('click', event => {
    if (event.target !== panel) return;
    const box = panel.getBoundingClientRect();
    const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    if (!inside) panel.close();
  });
  panel.addEventListener('close', () => {
    // Native modal close restores focus synchronously. Only supply a fallback
    // when nothing took focus; a queued close event must not steal it back.
    if (document.activeElement === document.body) lastOpener?.focus();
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


function renderPreferences() { updateCopy(); syncControls(); showStats(); showBoard(); renderBanner(); renderSummit(); }
for (const choice of ['dark', 'light'] as const) {
  el('theme-' + choice).addEventListener('click', () => {
    theme = choice;
    remember('chirripo-theme', theme);
    renderPreferences();
  });
}
for (const lang of ['es', 'en'] as const) {
  el('lang-' + lang).addEventListener('click', () => { setLocale(lang); renderPreferences(); });
}
renderPreferences();
void refreshQuietly(true);
setInterval(() => void refreshQuietly(), 30_000);