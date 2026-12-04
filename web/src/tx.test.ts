import { Account, Address, Keypair, SorobanDataBuilder, Transaction, TransactionBuilder, rpc, xdr } from '@stellar/stellar-sdk';
import { describe, expect, it, vi } from 'vitest';
import { Client } from './bindings/src/index.js';
import { contractId, networkPassphrase, rpcUrl } from './config.ts';
import * as transactions from './tx.ts';
import { REFUNDABLE_BUFFER_STROOPS, resourceMargin, submitAction } from './tx.ts';
import varial from '@stellar/varial-sdk';
import { onTestnet, signForPlayer, WalletError } from './wallet.ts';

describe('Varial deadlines', () => {
  it.each([['network', 15_000], ['address', 15_000], ['signature', 150_000]])('times out a stalled %s call', async (kind, ms) => {
    vi.useFakeTimers();
    const network = vi.spyOn(varial, 'getNetwork').mockResolvedValue({ networkPassphrase } as Awaited<ReturnType<typeof varial.getNetwork>>);
    const address = vi.spyOn(varial, 'getAddress').mockResolvedValue({ address: 'test' });
    const sign = vi.spyOn(varial, 'signTransaction');
    const stall = () => new Promise<never>(() => {});
    try {
      if (kind === 'network') network.mockImplementation(stall);
      else if (kind === 'address') address.mockImplementation(stall);
      else sign.mockImplementation(stall);
      const done = vi.fn();
      const result = (kind === 'network' ? onTestnet() : signForPlayer('unsigned', 'test')).catch(done);
      await vi.advanceTimersByTimeAsync(ms - 1);
      expect(done).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(done).toHaveBeenCalledWith(expect.objectContaining({ key: 'walletTimeout' }));
      await result;
    } finally { vi.restoreAllMocks(); vi.useRealTimers(); }
  });
});

describe('write controls', () => {
  // Only the DOM operations main.ts uses; wallet and RPC are mocked below.
  class Node {
    hidden = false;
    disabled = false;
    textContent = '';
    value = '';
    focus = vi.fn();
    prepend(child: Node) { this.children.unshift(child); }
    dataset: Record<string, string> = {};
    parentElement = { title: '', setAttribute: vi.fn() };
    style = { setProperty: vi.fn() };
    classList = { add: vi.fn(), remove() {}, toggle() {} };
    children: Node[] = [];
    open = false;
    showModal() { this.open = true; }
    close() { this.open = false; }
    handlers = new Map<string, (event: { preventDefault(): void }) => void>();
    addEventListener(name: string, handler: (event: { preventDefault(): void }) => void) { this.handlers.set(name, handler); }
    fire(name = 'click') { this.handlers.get(name)?.({ preventDefault() {} }); }
    querySelector() { return new Node(); }
    insertCell() { return new Node(); }
    append(...children: Node[]) { this.children.push(...children); }
    replaceChildren(...children: Node[]) { this.children = children; }
    attributes = new Map<string, string>();
    setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  }

  async function withWriteControls(check: (ui: ReturnType<typeof writeControls>) => Promise<void>) {
    const ui = writeControls();
    try {
      vi.resetModules();
      await import('./main.ts');
      ui.node('header-wallet').fire();
      ui.node('connect-varial').fire();
      await ui.flush();
      await check(ui);
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      vi.doUnmock('./bindings/src/index.js');
      vi.doUnmock('./game.ts');
      vi.doUnmock('./tx.ts');
      vi.doUnmock('./wallet.ts');
      vi.doUnmock('./flags.ts');
      vi.doUnmock('./mountain.ts');
    }
  }

  function writeControls() {
    const nodes = new Map<string, Node>();
    const node = (id: string) => {
      if (!nodes.has(id)) nodes.set(id, new Node());
      return nodes.get(id)!;
    };
    const trail = new Node();
    const cardButtons = [trail, ...Array.from({ length: 6 }, () => new Node())];
    Object.assign(node('card-templates'), { content: { querySelectorAll: () => cardButtons } });
    const radios: Node[] = [];
    const renderMountain = vi.fn();
    const player = Keypair.random().publicKey();
    const stats = { rev: 9n, shinies: 0, nick: null, guide: false, erased: false, bootsRemaining: 0, guides: 0n, erases: 0n, boots: 0n, camp: 0, flag_style: 1, turns: 0, best: 0, quetzals: 0, flags: 0, minutes: null, hand: [0, 1, 3], expires_ledger: 0, turns_total: 0n, rests: 0n, falls: 0n, landslides: 0n };
    const getStats = vi.fn().mockResolvedValue(stats);
    let stalledStats!: typeof import('./game.ts').getStats;
    const act = vi.fn().mockResolvedValue({ value: null });
    const getBoard = vi.fn().mockRejectedValue(new Error('leaderboard unavailable'));
    type Status = { status: string; returnValue?: xdr.ScVal };
    let settleRecovery!: (result: Status) => void;
    const recoverAction = vi.fn(() => new Promise<Status>(resolve => { settleRecovery = resolve; }));
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
    vi.stubGlobal('document', {
      documentElement: new Node(), getElementById: node,
      querySelector: (selector: string) => node(selector.slice(1)),
      addEventListener() {},
      createElement: (tag: string) => { const element = new Node(); if (tag === 'input') radios.push(element); return element; },
      createElementNS: () => new Node(),
      querySelectorAll: () => [],
    });
    vi.doMock('./bindings/src/index.js', () => ({ Client: class extends Client {
      constructor(options: Client['options']) {
        super(options);
        // Let climb finish normally; only the real player simulation hits the stalled fetch.
        this.climb = vi.fn().mockResolvedValue({ result: { camp: 0, expires_ledger: 0, turns: 0, hand: [0, 1, 3] } });
      }
    } }));
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), ms);
      return controller.signal;
    });
    const stalledFetch = vi.fn((_url, init: RequestInit) => new Promise((_, reject) => {
      init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
    }));
    vi.stubGlobal('fetch', stalledFetch);
    vi.spyOn(rpc.Server.prototype, 'getLatestLedger').mockResolvedValue({ sequence: 1 } as rpc.Api.GetLatestLedgerResponse);
    // Keep the error constructors shared with the test after resetting main's module state.
    vi.doMock('./tx.ts', () => transactions);
    vi.doMock('./game.ts', async importOriginal => {
      const real = await importOriginal<typeof import('./game.ts')>();
      stalledStats = real.getStats;
      return { act, decodeTurn: real.decodeTurn, getStats, getBoard, recoverAction };
    });
    const connectWallet = vi.fn<() => Promise<string | null>>().mockResolvedValue(player);
    vi.doMock('./wallet.ts', async importOriginal => ({ ...await importOriginal<typeof import('./wallet.ts')>(),
      WalletError, connectWallet, disconnectWallet: async () => {}, onTestnet: async () => true,
    }));
    vi.doMock('./flags.ts', () => ({ flagNames: ['costaRica', 'flagSummits', 'flagForest'], flagIcon: () => new Node() }));
    vi.doMock('./mountain.ts', () => ({ renderMountain }));
    return { node, trail, cardButtons, radios, player, stats, renderMountain, getStats, act, recoverAction, stalledFetch, connectWallet,
      settleRecovery: (result: Status) => settleRecovery(result),
      readStalledStats: () => stalledStats(player),
      flush: () => vi.advanceTimersByTimeAsync(0),
    };
  }

  it('refreshes after a stale hand and uses the new revision for the next play', () =>
    withWriteControls(async ({ node, trail, act, getStats, stats, flush }) => {
      getStats.mockResolvedValue({ ...stats, rev: 12n });
      act.mockRejectedValueOnce(new transactions.TxError('staleTurn', 'SIMULATION_FAILED'));
      trail.fire();
      node('play-card').fire();
      await flush();
      expect(node('banner-title').textContent).toMatch(/mano cambió/);
      expect(act).toHaveBeenNthCalledWith(1, expect.objectContaining({ expected: 9n }), expect.any(Function));
      act.mockRejectedValueOnce(new transactions.TxError('unconfirmed', 'TEST_STOP'));
      trail.fire();
      node('play-card').fire();
      await flush();
      expect(act).toHaveBeenNthCalledWith(2, expect.objectContaining({ expected: 12n }), expect.any(Function));
    }));

  it('keeps the last Boots charge spent when the confirmed play readback is stale', () =>
    withWriteControls(async ({ node, trail, cardButtons, act, getStats, stats, flush }) => {
      const active = { ...stats, bootsRemaining: 1, turns: 3, expires_ledger: 720 };
      getStats.mockResolvedValue(active);
      node('refresh').fire();
      await flush();
      expect(node('bonus-boots').textContent).toBe('Botas ·1');
      expect(node('bonus-boots').parentElement.setAttribute).toHaveBeenCalledWith('aria-label', 'Botas: +1 en 1 jugada');
      expect(trail.attributes.get('aria-label')).toContain('Botas: +2 pasos');

      act.mockResolvedValueOnce({ value: { best: 0, camp: 0, camp_before: 0, card: 3, expires_ledger: 725, flags: 0,
        hand: active.hand, landslide: false, quetzal: false, shiny: false, quetzals: 0, rested: true, roll: 0, summit: false, turns: 4 } });
      cardButtons[3].fire();
      node('play-card').fire();
      await flush();
      expect(node('bonus-boots').textContent).toBe('Sin Botas');
      expect(trail.attributes.get('aria-label')).not.toContain('Botas:');
      expect(trail.disabled).toBe(true);

      getStats.mockResolvedValue({ ...active, rev: active.rev + 1n, bootsRemaining: 0, turns: 4, expires_ledger: 725 });
      node('refresh').fire();
      await flush();
      expect(node('bonus-boots').textContent).toBe('Sin Botas');
      expect(trail.attributes.get('aria-label')).toContain('+1 paso');
      expect(trail.disabled).toBe(false);

      getStats.mockResolvedValue(active);
      node('refresh').fire();
      await flush();
      expect(node('bonus-boots').textContent).toBe('Sin Botas');
      expect(trail.attributes.get('aria-label')).not.toContain('Botas:');
    }));

  it('decodes the void return from abandon using the generated contract spec', () => {
    const client = new Client({ contractId, networkPassphrase, rpcUrl });
    expect(transactions.decodeReturn(client, 'abandon', xdr.ScVal.scvVoid())).toBeNull();
    expect(() => transactions.decodeReturn(client, 'abandon', xdr.ScVal.scvBool(true))).toThrow();
  });

  it('reveals a new hand once, even if a later deal repeats the same cards', () =>
    withWriteControls(async ({ node, getStats, stats, flush }) => {
      const { add } = node('hand').classList;
      expect(add).toHaveBeenCalledExactlyOnceWith('deal');
      node('refresh').fire();
      await flush();
      expect(add).toHaveBeenCalledTimes(1);
      getStats.mockResolvedValue({ ...stats, rev: stats.rev + 1n });
      node('refresh').fire();
      await flush();
      expect(add).toHaveBeenNthCalledWith(2, 'deal');
    }));

  it('mounts only dealt card buttons and refuses a click from an undealt button', () =>
    withWriteControls(async ({ node, cardButtons, act, flush }) => {
      expect(node('hand').children.map(slot => slot.children[0])).toEqual([cardButtons[0], cardButtons[1], cardButtons[3]]);
      cardButtons[2].disabled = false;
      cardButtons[2].fire();
      node('play-card').fire();
      await flush();
      expect(act).not.toHaveBeenCalled();
    }));

  it('submits one nickname write only after ASCII validation', () =>
    withWriteControls(async ({ node, player, stats, act, flush }) => {
      const profile = node('panel-statistics');
      profile.hidden = false;
      expect(node('panel-nick').open).toBe(false);
      node('edit-nick').fire();
      expect(node('panel-nick').open).toBe(true);
      expect(node('save-nick').disabled).toBe(true);
      node('nick').value = '  ab  ';
      node('nick').fire('input');
      expect(node('nick-count').textContent).toBe('2/16');
      expect(node('nick-hint').textContent).toContain('al menos 3');
      node('nick').value = 'a'.repeat(17);
      node('nick').fire('input');
      expect(node('nick-hint').textContent).toContain('máximo 16');
      node('nick').value = 'Inválido';
      node('nick').fire('input');
      node('nick-form').fire('submit');
      await flush();
      expect(act).not.toHaveBeenCalled();
      expect(node('nick-hint').textContent).toContain('sin tildes');
      node('cancel-nick').fire();
      expect(node('panel-nick').open).toBe(false);
      expect(act).not.toHaveBeenCalled();
      node('edit-nick').fire();
      expect(node('nick').value).toBe(stats.nick ?? '');
      expect(node('save-nick').disabled).toBe(true);
      expect(profile.hidden).toBe(false);
      node('nick').value = '  Pura Vida_5  ';
      node('nick').fire('input');
      expect(node('nick-count').textContent).toBe('11/16');
      expect(node('save-nick').disabled).toBe(false);
      node('nick-form').fire('submit');
      node('nick-form').fire('submit');
      await flush();
      expect(node('panel-nick').open).toBe(false);
      expect(act).toHaveBeenCalledExactlyOnceWith({ method: 'set_nick', player, nick: 'Pura Vida_5' }, expect.any(Function));
      expect(profile.hidden).toBe(false);
      expect(node('nick-status').dataset.tone).toBe('safe');
      expect(node('nick-status-title').textContent).toBe('Apodo guardado.');
    }));

  it.each([false, true])('removes a nickname only on confirmation and stays on Perfil (reject: %s)', rejected =>
    withWriteControls(async ({ node, player, stats, getStats, act, flush }) => {
      const profile = node('panel-statistics');
      profile.hidden = false;
      expect(node('remove-nick').hidden).toBe(true);
      getStats.mockResolvedValue({ ...stats, nick: 'Hiker' });
      node('refresh').fire();
      await flush();
      expect(node('remove-nick').hidden).toBe(false);
      expect(act).not.toHaveBeenCalled();
      let sending = '';
      act.mockImplementationOnce(async (_action, onStep) => {
        onStep('sending');
        sending = node('nick-status-title').textContent;
        if (rejected) throw new WalletError('signatureRejected');
      });
      node('edit-nick').fire();
      node('remove-nick').fire();
      expect(node('panel-nick').open).toBe(false);
      expect(node('panel-remove-nick').open).toBe(true);
      expect(act).not.toHaveBeenCalled();
      node('confirm-remove-nick').fire();
      node('confirm-remove-nick').fire();
      await flush();
      expect(act).toHaveBeenCalledExactlyOnceWith({ method: 'clear_nick', player }, expect.any(Function));
      expect(node('panel-remove-nick').open).toBe(false);
      expect(profile.hidden).toBe(false);
      expect(sending).toBe('Enviando');
      expect(node('nick-status').dataset.tone).toBe(rejected ? 'danger' : 'safe');
      if (rejected) expect(node('nick-status-detail').textContent).toMatch(/rechaz/i);
      else expect(node('nick-status-title').textContent).toBe('Apodo quitado.');
      expect(node('nick').value).toBe(rejected ? 'Hiker' : '');
      expect(node('profile-name').textContent).toBe(rejected ? 'Hiker' : node('address').textContent);
      expect(node('remove-nick').hidden).toBe(!rejected);
    }));

  it('shows flag progress and wallet or fee failures without leaving Perfil', () =>
    withWriteControls(async ({ node, radios, act, flush }) => {
      const profile = node('panel-statistics');
      profile.hidden = false;
      radios[2].fire('change');
      let sending = '';
      act.mockImplementationOnce(async (_action, onStep) => {
        onStep('sending');
        sending = node('flag-status-title').textContent;
        throw new WalletError('signatureRejected');
      });
      node('save-flag').fire();
      await flush();
      expect(profile.hidden).toBe(false);
      expect(sending).toBe('Enviando');
      expect(node('flag-status').dataset.tone).toBe('danger');
      expect(node('flag-status-icon').attributes.get('href')).toBe('#i-alert');
      expect(node('flag-status-detail').textContent).toMatch(/rechaz/i);
      act.mockRejectedValueOnce(new transactions.TxError('feeTooHigh', 'TEST_FEE'));
      node('save-flag').fire();
      await flush();
      expect(node('flag-status-detail').textContent).toContain('2 XLM');
      node('save-flag').fire();
      await flush();
      expect(node('flag-status-title').textContent).toBe('Bandera guardada.');
    }));

  it('offers a dismissible Varial install notice after a missing header connection', () =>
    withWriteControls(async ({ node, connectWallet, flush }) => {
      const wallet = node('header-wallet');
      wallet.fire();
      await flush();
      expect(node('wallet-install-notice').hidden).toBe(true);
      connectWallet.mockResolvedValueOnce(null);
      wallet.fire();
      node('connect-varial').fire();
      await flush();
      expect(node('wallet-install-notice').hidden).toBe(false);
      node('dismiss-wallet-install').fire();
      expect(node('wallet-install-notice').hidden).toBe(true);
      connectWallet.mockRejectedValueOnce(new WalletError('missing'));
      wallet.fire();
      node('connect-varial').fire();
      await flush();
      expect(node('wallet-install-notice').hidden).toBe(false);
    }));

  it('uses the same camp for the HUD and mountain, including after a summit reset', () =>
    withWriteControls(async ({ node, cardButtons, stats, getStats, renderMountain, act, flush }) => {
      getStats.mockResolvedValue({ ...stats, camp: 9, hand: [0, 2, 6] });
      node('refresh').fire();
      await flush();
      expect(node('camp').textContent).toBe('Base Crestones');
      expect(node('step-count').textContent).toBe('Paso 9 de 12');
      expect(renderMountain.mock.lastCall?.[0]).toBe(9);

      vi.stubGlobal('matchMedia', () => ({ matches: false }));
      act.mockResolvedValueOnce({ value: { camp: 12, camp_before: 9, card: 2, summit: true,
        best: 4, expires_ledger: 0, flags: 1, hand: [0, 1, 3], landslide: false,
        quetzal: false, shiny: false, quetzals: 0, rested: false, roll: 6, turns: 4 } });
      getStats.mockResolvedValue({ ...stats, rev: stats.rev + 1n, flags: 1 });
      cardButtons[2].fire();
      node('play-card').fire();
      await flush();
      expect(node('camp').textContent).toBe('Cumbre del Chirripó');
      expect(renderMountain.mock.lastCall?.[0]).toBe(12);
      node('next-climb').fire();
      node('panel-summit').fire('close');
      expect(node('hand').focus).toHaveBeenCalledOnce();
      expect(node('intro').hidden).toBe(true);
      expect(node('camp').textContent).toBe('San Gerardo');
      expect(renderMountain.mock.lastCall?.[0]).toBe(0);
    }));

  it('disconnects and reconnects using the same header button', () =>
    withWriteControls(async ({ node, flush }) => {
      const wallet = node('header-wallet');
      expect(wallet.attributes.get('aria-label')).toBe('Desconectar');
      wallet.fire();
      await flush();
      expect(wallet.attributes.get('aria-label')).toBe('Conectar');
      expect(node('address').hidden).toBe(true);
      expect(node('intro').hidden).toBe(false);
      wallet.fire();
      node('connect-varial').fire();
      await flush();
      expect(wallet.attributes.get('aria-label')).toBe('Desconectar');
      expect(node('address').hidden).toBe(false);
      expect(node('intro').hidden).toBe(false);
    }));

  it('returns to connected Inicio when the summit is dismissed', () =>
    withWriteControls(async ({ node, trail, stats, getStats, act, flush }) => {
      node('intro-play').fire();
      getStats.mockResolvedValue({ ...stats, camp: 11, expires_ledger: 720 });
      node('refresh').fire();
      await flush();
      act.mockResolvedValueOnce({ value: { camp: 12, camp_before: 11, card: 0, summit: true,
        best: 6, expires_ledger: 0, flags: 1, hand: [0, 1, 3], landslide: false,
        quetzal: false, shiny: false, quetzals: 0, rested: false, roll: 6, turns: 6 } });
      getStats.mockResolvedValue({ ...stats, rev: stats.rev + 1n, flags: 1 });
      trail.fire();
      node('play-card').fire();
      await flush();
      const summit = node('panel-summit');
      expect(summit.open).toBe(true);
      expect(node('new-record').hidden).toBe(false);
      expect(node('summit-birds').hidden).toBe(true);
      expect(node('summit-shinies').hidden).toBe(true);
      expect(node('intro').hidden).toBe(true);
      summit.close();
      summit.fire('close');
      expect(node('intro').hidden).toBe(false);
      expect(node('intro-title').focus).toHaveBeenCalledOnce();
      expect(node('intro-play').hidden).toBe(false);
      expect(node('header-wallet').attributes.get('aria-label')).toBe('Desconectar');
      node('intro-play').fire();
      expect(node('intro').hidden).toBe(true);
      expect(node('step-count').textContent).toBe('Paso 0 de 12');
    }));

  it('updates the stats panel average and announces a locally expired climb once', () =>
    withWriteControls(async ({ node, cardButtons, stats, getStats, act, flush }) => {
      const active = { ...stats, camp: 3, flags: 3, turns: 4, turns_total: 29n, expires_ledger: 720, hand: [1, 2, 3] };
      getStats.mockResolvedValue(active);
      node('refresh').fire();
      await flush();
      expect(node('stat-average').textContent).toBe('9,7');
      expect(node('hand').children.map(slot => slot.children[0])).toEqual([cardButtons[1], cardButtons[2], cardButtons[3]]);
      const expired = { ...active, camp: 0, turns: 0, expires_ledger: 0, hand: [0, 1, 3] };
      getStats.mockResolvedValue(expired);
      node('refresh').fire();
      await flush();
      expect(node('banner-detail').textContent).toContain('Te bajaste del cerro');
      act.mockImplementationOnce(async (action, onStep) => {
        expect(action).toEqual(expect.objectContaining({ method: 'play', card: 3, expected: 9n }));
        onStep('signature');
        expect(node('banner-title').textContent).toBe('Firma en Varial…');
        getStats.mockResolvedValue({ ...expired, rev: expired.rev + 1n, turns: 1, turns_total: 30n, rests: 1n, falls: 1n, expires_ledger: 1440, hand: [2, 1, 6] });
        return { value: { best: 0, camp_before: 0, camp: 0, card: 3, expires_ledger: 1440, flags: 3,
          hand: [2, 1, 6], landslide: false, quetzal: false, shiny: false, quetzals: 0, rested: true, roll: 0, summit: false, turns: 1 } };
      });
      cardButtons[3].fire();
      node('play-card').fire();
      await flush();
      expect(node('banner-title').textContent).toBe('Campamento listo · Tiempo renovado');
      expect(node('banner-detail').textContent).not.toContain('Te bajaste del cerro');
      expect(node('stat-falls').textContent).toBe('1');
      expect(node('stat-average').textContent).toBe('10');
      expect(node('hand').children.map(slot => slot.children[0])).toEqual([cardButtons[2], cardButtons[1], cardButtons[6]]);
    }));

  it('keeps the confirmed flag and unlocks after wallet timeout and a stalled post-recovery player read', () =>
    withWriteControls(async ({ node, trail, radios, renderMountain, getStats, act, recoverAction, stalledFetch,
      settleRecovery, readStalledStats, flush }) => {
      expect(trail.disabled).toBe(false);
      radios[2].fire('change');
      getStats.mockRejectedValueOnce(new Error('player read unavailable'));
      node('save-flag').fire();
      await flush();
      expect(node('banner-title').textContent).toBe('Bandera guardada.');
      expect(renderMountain.mock.lastCall?.[1]).toBe(2);
      expect(node('save-flag').disabled).toBe(true);
      radios[1].fire('change');
      act.mockRejectedValueOnce(new WalletError('walletTimeout'));
      node('save-flag').fire();
      await flush();
      expect(node('banner-title').textContent).toContain('Varial no respondió');
      expect(trail.disabled).toBe(false);
      const pending = new transactions.PendingTxError('SUBMISSION_UNKNOWN', 'test-hash', 120);
      act.mockRejectedValueOnce(pending);
      node('save-flag').fire();
      await flush();
      expect(recoverAction).toHaveBeenCalledWith(pending);
      expect(trail.disabled).toBe(true);
      trail.fire();
      node('play-card').fire();
      expect(act).toHaveBeenCalledTimes(3);
      getStats.mockImplementationOnce(readStalledStats);
      settleRecovery({ status: 'SUCCESS' });
      await flush();
      expect(trail.disabled).toBe(true);
      expect(stalledFetch).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(8_000);
      expect(trail.disabled).toBe(false);
      expect(renderMountain.mock.lastCall?.[1]).toBe(1);
      expect(node('save-flag').disabled).toBe(true);
      expect(node('banner-title').textContent).toBe('Bandera guardada.');
      act.mockRejectedValueOnce(pending);
      trail.fire();
      node('play-card').fire();
      await flush();
      settleRecovery({ status: 'UNKNOWN' });
      await flush();
      expect(trail.disabled).toBe(false);
      expect(node('recovery-warning')).toHaveProperty('hidden', false);
      expect(node('tx-explorer')).toHaveProperty('href', 'https://stellar.expert/explorer/testnet/tx/test-hash');
      node('recheck').fire();
      await flush();
      const turn = { best: 0, camp: 1, camp_before: 0, card: 0, expires_ledger: 721, flags: 0,
        hand: [0, 1, 3], landslide: false, quetzal: false, quetzals: 0, rested: false, roll: 4, shiny: false, summit: false, turns: 1 };
      const returnValue = xdr.ScVal.scvMap(Object.entries(turn).map(([key, value]) => new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol(key), val: Array.isArray(value) ? xdr.ScVal.scvVec(value.map(n => xdr.ScVal.scvU32(n)))
          : typeof value === 'boolean' ? xdr.ScVal.scvBool(value) : xdr.ScVal.scvU32(value),
      })));
      expect(transactions.decodeReturn(new Client({ contractId, networkPassphrase, rpcUrl }), 'play', returnValue)).toEqual(turn);
      settleRecovery({ status: 'SUCCESS', returnValue });
      await flush();
      expect(node('banner-title').textContent).toContain('Dado: 4');
      expect(node('recovery-warning')).toHaveProperty('hidden', true);
      expect(act).toHaveBeenCalledTimes(4);
      expect(node('board-state').textContent).toContain('No pudimos consultar la tabla');
    }));

  it('keeps the newer confirmed flag when rechecking an older unknown save succeeds', () =>
    withWriteControls(async ({ node, radios, player, stats, renderMountain, getStats, act, recoverAction,
      settleRecovery, flush }) => {
      const pending = new transactions.PendingTxError('SUBMISSION_UNKNOWN', 'older-flag-hash', 120);
      const save = node('save-flag');
      radios[0].fire('change');
      act.mockRejectedValueOnce(pending);
      save.fire();
      await flush();
      expect(act).toHaveBeenNthCalledWith(1, { method: 'set_flag', player, style: 0 }, expect.any(Function));
      settleRecovery({ status: 'UNKNOWN' });
      await flush();
      expect(node('recovery-warning')).toHaveProperty('hidden', false);

      getStats.mockResolvedValue({ ...stats, flag_style: 2 });
      radios[2].fire('change');
      save.fire();
      await flush();
      expect(act).toHaveBeenNthCalledWith(2, { method: 'set_flag', player, style: 2 }, expect.any(Function));
      expect(renderMountain.mock.lastCall?.[1]).toBe(2);

      node('recheck').fire();
      await flush();
      expect(recoverAction).toHaveBeenCalledTimes(2);
      expect(recoverAction).toHaveBeenLastCalledWith(pending);
      settleRecovery({ status: 'SUCCESS' });
      await flush();
      expect(node('recovery-warning')).toHaveProperty('hidden', true);
      expect(renderMountain.mock.lastCall?.[1]).toBe(2);
      radios[2].fire('change');
      expect(save.disabled).toBe(true);
      expect(node('banner-title').textContent).toBe('Bandera guardada.');
    }));

  it('keeps the newer recovered flag when rechecking an older unknown save succeeds', () =>
    withWriteControls(async ({ node, radios, player, stats, renderMountain, getStats, act, recoverAction,
      settleRecovery, flush }) => {
      const older = new transactions.PendingTxError('SUBMISSION_UNKNOWN', 'older-flag-hash', 120);
      const newer = new transactions.PendingTxError('SUBMISSION_UNKNOWN', 'newer-flag-hash', 121);
      const save = node('save-flag');
      radios[0].fire('change');
      act.mockRejectedValueOnce(older);
      save.fire();
      await flush();
      expect(act).toHaveBeenNthCalledWith(1, { method: 'set_flag', player, style: 0 }, expect.any(Function));
      expect(recoverAction).toHaveBeenNthCalledWith(1, older);
      settleRecovery({ status: 'UNKNOWN' });
      await flush();
      expect(node('recovery-warning')).toHaveProperty('hidden', false);

      getStats.mockResolvedValue({ ...stats, flag_style: 2 });
      radios[2].fire('change');
      act.mockRejectedValueOnce(newer);
      save.fire();
      await flush();
      expect(act).toHaveBeenNthCalledWith(2, { method: 'set_flag', player, style: 2 }, expect.any(Function));
      expect(recoverAction).toHaveBeenNthCalledWith(2, newer);
      settleRecovery({ status: 'SUCCESS' });
      await flush();
      expect(renderMountain.mock.lastCall?.[1]).toBe(2);

      node('recheck').fire();
      await flush();
      expect(recoverAction).toHaveBeenCalledTimes(3);
      expect(recoverAction).toHaveBeenLastCalledWith(older);
      settleRecovery({ status: 'SUCCESS' });
      await flush();
      expect(node('recovery-warning')).toHaveProperty('hidden', true);
      expect(renderMountain.mock.lastCall?.[1]).toBe(2);
      radios[2].fire('change');
      expect(save.disabled).toBe(true);
      expect(node('banner-title').textContent).toBe('Bandera guardada.');
    }));
});

describe('recovery deadline', () => {
  it('returns unknown within three minutes even when the status endpoint stalls', async () => {
    vi.useFakeTimers();
    try {
      const poll = vi.fn(() => new Promise<never>(() => {}));
      const done = vi.fn();
      void transactions.resolvePending(poll, new transactions.PendingTxError('SUBMISSION_UNKNOWN', 'hash', 1)).then(done);
      await vi.advanceTimersByTimeAsync(179_999);
      expect(done).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(done).toHaveBeenCalledWith({ status: 'UNKNOWN' });
    } finally { vi.useRealTimers(); }
  });
});

describe('resourceMargin', () => {
  it('rounds up multipliers for the ordinary write budget', () => {
    expect(resourceMargin({ instructions: 101, diskReadBytes: 1001, writeBytes: 648, fee: 100n })).toEqual({
      instructions: 127, diskReadBytes: 3812, writeBytes: 2508, fee: 150n,
    });
  });

  it('adds byte headroom even if simulation declares none, and rounds the fee up', () => {
    expect(resourceMargin({ instructions: 0, diskReadBytes: 0, writeBytes: 0, fee: 101n })).toEqual({
      instructions: 0, diskReadBytes: 2560, writeBytes: 1536, fee: 152n,
    });
  });
});

function fixture(fee = '100', restoreFee?: string) {
  const keypair = Keypair.random();
  const player = keypair.publicKey();
  const server = new rpc.Server(rpcUrl);
  const account = vi.spyOn(server, 'getAccount').mockImplementation(async () => new Account(player, '9'));
  const data = () => new SorobanDataBuilder().setResources(100, 100, 100).setResourceFee(fee);
  const simulation = vi.spyOn(server, 'simulateTransaction').mockResolvedValue({
    _parsed: true, id: 'test', latestLedger: 1, events: [], minResourceFee: fee,
    transactionData: data(), result: { auth: [], retval: xdr.ScVal.scvVoid() },
    ...(restoreFee && { restorePreamble: { minResourceFee: restoreFee, transactionData: data().setResourceFee(restoreFee) } }),
  } as rpc.Api.SimulateTransactionResponse);
  const send = vi.spyOn(server, 'sendTransaction').mockResolvedValue({
    status: 'PENDING', hash: 'unused', latestLedger: 1, latestLedgerCloseTime: 1,
  });
  const poll = vi.spyOn(server, 'getTransaction').mockResolvedValue({
    status: rpc.Api.GetTransactionStatus.SUCCESS, returnValue: xdr.ScVal.scvVoid(),
  } as rpc.Api.GetTransactionResponse);
  const sign = vi.fn(async (unsigned: string) => {
    const tx = TransactionBuilder.fromXDR(unsigned, networkPassphrase) as Transaction;
    tx.sign(keypair);
    return tx.toXDR();
  });
  const options = { server, sign, client: new Client({ contractId, networkPassphrase, rpcUrl }) };
  const run = () => submitAction({ method: 'set_flag', player, style: 3 }, options);
  const play = () => submitAction({ method: 'play', player, card: 0, expected: 0n }, options);
  return { run, play, account, simulation, send, poll, sign, server, keypair };
}

describe('submitAction', () => {
  it.each(['set_nick', 'clear_nick'] as const)('encodes %s through the shared pipeline with one signature', async method => {
    const { keypair, sign, send, server } = fixture();
    const client = new Client({ contractId, networkPassphrase, rpcUrl });
    const player = keypair.publicKey();
    const args = method === 'set_nick' ? { player, nick: 'Pura Vida_5' } : { player };
    const action = method === 'set_nick' ? { method, player, nick: args.nick! } : { method, player };
    const result = await submitAction(action, { server, sign, client });
    expect(sign).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
    const [tx] = send.mock.calls[0];
    expect(tx.operations[0]).toMatchObject({ type: 'invokeHostFunction', func: xdr.HostFunction.hostFunctionTypeInvokeContract(
      new xdr.InvokeContractArgs({ contractAddress: new Address(contractId).toScAddress(),
        functionName: method, args: client.spec.funcArgsToScVals(method, args) }),
    ) });
    expect(result.value).toBeNull();
  });

  it('rejects an expired envelope locally without sending', async () => {
    vi.useFakeTimers();
    try {
      const { run, sign, send } = fixture();
      const original = sign.getMockImplementation()!;
      sign.mockImplementationOnce(async unsigned => {
        const signed = await original(unsigned);
        const tx = TransactionBuilder.fromXDR(signed, networkPassphrase) as Transaction;
        expect(Number(tx.timeBounds!.maxTime) - Math.floor(Date.now() / 1_000)).toBe(180);
        vi.setSystemTime((Number(tx.timeBounds!.maxTime) + 1) * 1_000);
        return signed;
      });
      await expect(run()).rejects.toMatchObject({ key: 'expired', code: 'TX_EXPIRED' });
      expect(send).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
  it.each([['padded action', '13333267', undefined], ['restore', '100', '19999901']])(
    'rejects the over-cap %s before requesting a signature', async (_, fee, restoreFee) => {
      const { run, sign, send } = fixture(fee, restoreFee);
      await expect(run()).rejects.toMatchObject({ key: 'feeTooHigh', code: 'FEE_CAP' });
      expect(sign).not.toHaveBeenCalled();
      expect(send).not.toHaveBeenCalled();
    },
  );

  it.each(['no', 'wrong', 'two'])('rejects an unchanged envelope with %s signatures', async (kind) => {
    const { run, sign, send, keypair } = fixture();
    sign.mockImplementation(async unsigned => {
      const tx = TransactionBuilder.fromXDR(unsigned, networkPassphrase) as Transaction;
      if (kind === 'wrong') tx.sign(Keypair.random());
      if (kind === 'two') tx.sign(keypair, Keypair.random());
      return tx.toXDR();
    });
    await expect(run()).rejects.toMatchObject({ key: 'unconfirmed', code: 'BAD_SIGNATURE' });
    expect(send).not.toHaveBeenCalled();
  });

  it.each(['absent', 'transport', 'present'])('checks ledger entries when getAccount fails (%s)', async kind => {
    const { account, server, run } = fixture();
    account.mockRejectedValue(new Error('Could not load account'));
    const entries = vi.spyOn(server, 'getLedgerEntries');
    if (kind === 'transport') entries.mockRejectedValue(new Error('RPC offline'));
    else entries.mockResolvedValue({ latestLedger: 1, entries: kind === 'absent' ? [] : [{}] } as Awaited<ReturnType<typeof server.getLedgerEntries>>);
    await expect(run()).rejects.toMatchObject(kind === 'absent'
      ? { key: 'unfunded', code: 'ACCOUNT_NOT_FOUND' }
      : { key: 'simulationFailed', code: 'RPC_UNAVAILABLE' });
    expect(entries.mock.calls[0]?.[0].type).toBe('account');
  });

  it.each([['outside of the footprint', 'FOOTPRINT'], ['byte-write resources exceeds amount', 'RESOURCES'], ['resource_limit_exceeded', 'RESOURCES']])(
    'shows a safe simulation code for %s', async (error, code) => {
      const { simulation, run } = fixture();
      simulation.mockResolvedValue({ _parsed: true, id: 'test', latestLedger: 1, events: [], error });
      await expect(run()).rejects.toMatchObject({ key: 'simulationFailed', code });
    },
  );

  it('surfaces staleTurn on simulation Error #5 before requesting a signature', async () => {
    const { play, simulation, sign, send } = fixture();
    simulation.mockResolvedValue({ _parsed: true, id: 'test', latestLedger: 1, events: [], error: 'HostError: Error(Contract, #5)' });
    await expect(play()).rejects.toMatchObject({ key: 'staleTurn' });
    expect(sign).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('signs play with summit rent headroom and surfaces staleTurn on confirmation Error #5', async () => {
    const { play, poll, send, sign } = fixture();
    const event = new xdr.DiagnosticEvent({ inSuccessfulContractCall: false, event: new xdr.ContractEvent({
      ext: xdr.ExtensionPoint.v0(), contractId: null, type: xdr.ContractEventType.diagnostic,
      body: xdr.ContractEventBody.v0(new xdr.ContractEventV0({ topics: [xdr.ScVal.scvSymbol('error')],
        data: xdr.ScVal.scvError(xdr.ScError.sceContract(5)),
      })),
    }) });
    poll.mockResolvedValue({ status: rpc.Api.GetTransactionStatus.FAILED, diagnosticEventsXdr: [event] } as rpc.Api.GetTransactionResponse);
    await expect(play()).rejects.toMatchObject({ key: 'staleTurn' });
    expect(sign).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
    const [signed] = send.mock.calls[0];
    const envelope = (signed as Transaction).toEnvelope();
    if (envelope.type !== 'envelopeTypeTx' || envelope.value.tx.ext.type !== 'sorobanData') throw new Error('Missing data');
    expect(envelope.value.tx.ext.value.resourceFee).toBe(150n + REFUNDABLE_BUFFER_STROOPS);
    expect(signed.fee).toBe(String(250n + REFUNDABLE_BUFFER_STROOPS));
  });

  it('shows a short confirmation diagnostic without logging the raw event', async () => {
    const { poll, run } = fixture();
    const diagnostic = 'private details: operation byte-write resources exceeds amount';
    const event = new xdr.DiagnosticEvent({ inSuccessfulContractCall: false, event: new xdr.ContractEvent({
      ext: xdr.ExtensionPoint.v0(), contractId: null, type: xdr.ContractEventType.diagnostic,
      body: xdr.ContractEventBody.v0(new xdr.ContractEventV0({ topics: [xdr.ScVal.scvSymbol('log')],
        data: xdr.ScVal.scvVec([xdr.ScVal.scvString(diagnostic)]),
      })),
    }) });
    poll.mockResolvedValue({ status: rpc.Api.GetTransactionStatus.FAILED, diagnosticEventsXdr: [event] } as rpc.Api.GetTransactionResponse);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await expect(run()).rejects.toMatchObject({ key: 'unconfirmed', code: 'RESOURCES' });
      expect(warn).toHaveBeenCalledWith('[chirripo]', 'RESOURCES', expect.stringMatching(/^[a-f0-9]{8}$/));
      expect(JSON.stringify(warn.mock.calls)).not.toContain(diagnostic);
    } finally { warn.mockRestore(); }
  });

  it.each(['lost send', 'confirmation timeout'])('recovers %s by polling the original hash until a terminal status', async kind => {
    vi.useFakeTimers();
    try {
      const { run, send, poll } = fixture();
      const notFound = (latestLedger: number, latestLedgerCloseTime: number) => ({
        status: rpc.Api.GetTransactionStatus.NOT_FOUND, latestLedger, latestLedgerCloseTime, oldestLedger: 1,
      } as rpc.Api.GetTransactionResponse);
      poll.mockResolvedValue(notFound(1, 1));
      if (kind === 'lost send') send.mockRejectedValueOnce(new Error('lost response'));
      const pending = run().catch(error => error);
      await vi.advanceTimersByTimeAsync(60_000);
      const error = await pending;
      const sentTx = send.mock.calls[0][0] as Transaction;
      expect(error).toMatchObject({ key: 'pending',
        code: kind === 'lost send' ? 'SUBMISSION_UNKNOWN' : 'CONFIRMATION_TIMEOUT',
        hash: Array.from(sentTx.hash(), byte => byte.toString(16).padStart(2, '0')).join(''), expiresAt: Number(sentTx.timeBounds?.maxTime),
      });
      const first = error.expiresAt + 1;
      poll.mockClear().mockResolvedValueOnce(notFound(10, first)).mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce(notFound(10, first))
        .mockResolvedValue({ status: rpc.Api.GetTransactionStatus.FAILED } as rpc.Api.GetTransactionResponse);
      expect(transactions).toHaveProperty('resolvePending');
      const result = transactions.resolvePending(poll, error);
      await vi.advanceTimersByTimeAsync(15_000);
      await expect(result).resolves.toMatchObject({ status: 'FAILED' });
      expect(poll.mock.calls).toEqual(Array.from({ length: 4 }, () => [error.hash]));
      expect(send).toHaveBeenCalledTimes(1);
      poll.mockClear().mockResolvedValueOnce(notFound(20, first - 1))
        .mockResolvedValueOnce(notFound(21, first)).mockResolvedValueOnce(notFound(21, first))
        .mockResolvedValueOnce(notFound(22, first + 5));
      const expiry = transactions.resolvePending(poll, error);
      await vi.advanceTimersByTimeAsync(15_000);
      await expect(expiry).resolves.toEqual({ status: 'EXPIRED' });
      expect(poll).toHaveBeenCalledTimes(4);
      poll.mockImplementation(async () => ({ ...notFound(24 + poll.mock.calls.length, first + 10), oldestLedger: 2 } as rpc.Api.GetTransactionResponse));
      const missingHistory = transactions.resolvePending(poll, error);
      await vi.advanceTimersByTimeAsync(180_000);
      await expect(missingHistory).resolves.toEqual({ status: 'UNKNOWN' });
    } finally { vi.useRealTimers(); }
  });

  it('logs the hash prefix, never the full hash', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      const { hash } = await fixture().run();
      expect(info).toHaveBeenCalledWith('[chirripo]', 'SUCCESS', hash.slice(0, 8));
      expect(JSON.stringify(info.mock.calls)).not.toContain(hash);
    } finally { info.mockRestore(); }
  });
  it('preserves the footprint and signs the padded envelope; ignores the simulation return', async () => {
    const keypair = Keypair.random();
    const player = keypair.publicKey();
    const footprintKey = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: keypair.xdrPublicKey() }));
    const data = new SorobanDataBuilder().setResources(101, 1001, 648)
      .setResourceFee('100').setFootprint([footprintKey], []);
    const server = new rpc.Server(rpcUrl);
    vi.spyOn(server, 'getAccount').mockResolvedValue(new Account(player, '9'));
    vi.spyOn(server, 'simulateTransaction').mockResolvedValue({
      _parsed: true, id: 'test', latestLedger: 1, events: [], minResourceFee: '100',
      transactionData: data, result: { auth: [], retval: xdr.ScVal.scvU32(99) },
    });
    const send = vi.spyOn(server, 'sendTransaction').mockResolvedValue({
      status: 'PENDING', hash: 'unused', latestLedger: 1, latestLedgerCloseTime: 1,
    });
    // Only status and returnValue are consumed on the success path.
    const confirmed = { status: rpc.Api.GetTransactionStatus.SUCCESS, returnValue: xdr.ScVal.scvVoid() };
    const poll = vi.spyOn(server, 'getTransaction').mockResolvedValue(confirmed as rpc.Api.GetTransactionResponse);
    const onStep = vi.fn();
    const result = await submitAction({ method: 'set_flag', player, style: 3 }, {
      server, client: new Client({ contractId, networkPassphrase, rpcUrl }), onStep,
      sign: async unsigned => {
        const tx = TransactionBuilder.fromXDR(unsigned, networkPassphrase) as Transaction;
        const envelope = tx.toEnvelope();
        if (envelope.type !== 'envelopeTypeTx' || envelope.value.tx.ext.type !== 'sorobanData') throw new Error('Missing data');
        const soroban = envelope.value.tx.ext.value;
        expect(soroban.resources.footprint.toXdr()).toEqual(data.build().resources.footprint.toXdr());
        expect(soroban.resources.writeBytes).toBe(2508);
        expect(soroban.resourceFee).toBe(150n);
        expect(tx.fee).toBe('250');
        expect(tx.sequence).toBe('10');
        tx.sign(keypair);
        return tx.toXDR();
      },
    });
    expect(result.value).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
    expect(poll).toHaveBeenCalledWith(result.hash);
    expect(onStep.mock.calls.flat()).toEqual(['preparing', 'signature', 'sending', 'confirming']);
  });

  it('restores an archived record with a signed RestoreFootprint, then re-simulates and plays', async () => {
    const keypair = Keypair.random();
    const player = keypair.publicKey();
    const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: keypair.xdrPublicKey() }));
    const data = () => new SorobanDataBuilder().setResources(100, 100, 100).setResourceFee('100').setFootprint([key], []);
    const server = new rpc.Server(rpcUrl);
    vi.spyOn(server, 'getAccount').mockImplementation(async () => new Account(player, '9'));
    const base = { _parsed: true, id: 'test', latestLedger: 1, events: [], minResourceFee: '100', transactionData: data(), result: { auth: [], retval: xdr.ScVal.scvVoid() } };
    const simulate = vi.spyOn(server, 'simulateTransaction')
      .mockResolvedValueOnce({ ...base, restorePreamble: { minResourceFee: '200', transactionData: data().setResourceFee('200') } } as rpc.Api.SimulateTransactionResponse)
      .mockResolvedValueOnce(base as rpc.Api.SimulateTransactionResponse);
    const send = vi.spyOn(server, 'sendTransaction').mockResolvedValue({ status: 'PENDING', hash: 'unused', latestLedger: 1, latestLedgerCloseTime: 1 });
    const confirmed = { status: rpc.Api.GetTransactionStatus.SUCCESS, returnValue: xdr.ScVal.scvVoid() };
    vi.spyOn(server, 'getTransaction').mockResolvedValue(confirmed as rpc.Api.GetTransactionResponse);
    const signedOps: string[] = [];
    await submitAction({ method: 'set_flag', player, style: 1 }, {
      server, client: new Client({ contractId, networkPassphrase, rpcUrl }),
      sign: async unsigned => {
        const tx = TransactionBuilder.fromXDR(unsigned, networkPassphrase) as Transaction;
        signedOps.push(tx.operations[0].type);
        if (tx.operations[0].type === 'restoreFootprint') expect(tx.fee).toBe('300');
        tx.sign(keypair);
        return tx.toXDR();
      },
    });
    expect(signedOps).toEqual(['restoreFootprint', 'invokeHostFunction']);
    expect(simulate).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
