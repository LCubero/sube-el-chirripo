import { expect, test } from '@playwright/test';
import { Keypair, Networks, TransactionBuilder, scValToNative } from '@stellar/stellar-sdk';
import { Client } from '../src/bindings/src/index.js';
import { contractId, networkPassphrase, rpcUrl } from '../src/config.ts';

const camps = ['San Gerardo', 'Llano Bonito', 'Monte Sin Fe', 'Cuesta de los Arrepentidos',
  'Base Crestones', 'Valle de los Conejos', 'Cumbre del Chirripó'];
const secret = process.env.E2E_SECRET;

test('play Chirripó on Stellar Testnet', async ({ page }, info) => {
  test.skip(!secret, 'Set E2E_SECRET from the local chirripo-deployer Testnet identity to run.');
  if (!secret) return;
  let address: string;
  try { address = Keypair.fromSecret(secret).publicKey(); }
  catch { throw new Error('E2E_SECRET is not a valid Stellar secret.'); }
  const reader = new Client({ contractId, networkPassphrase, rpcUrl });
  const readClimb = async () => (await reader.climb({ player: address })).result;
  const playedRevisions: bigint[] = [];
  const shortAddress = `${address.slice(0, 4)}…${address.slice(-4)}`;
  const banner = page.locator('#banner-title');
  const intro = page.locator('#intro');
  const trail = (n: number) => page.locator(`[data-card="${n}"]`);
  const cards = page.locator('#hand [data-card]');
  const navigate = (screen: string) => page.locator(`.menu [data-destination="${screen}"]`).click();
  const open = (id: string) => page.locator('.session [data-open="' + id + '"]').click();
  const close = () => page.keyboard.press('Escape');
  async function preferred() {
    for (const index of [4, 6, 5, 2, 1, 0, 3]) if (await trail(index).count()) return index;
    throw new Error('No card in the hand');
  }
  const submissions = { attempted: 0, confirmed: 0 };
  const browserErrors: string[] = [];
  const redact = (s: string) => s.split(secret).join('[redacted]');
  const started = Date.now();
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).origin === 'https://soroban-testnet.stellar.org'
        && /"method"\s*:\s*"sendTransaction"/.test(request.postData() ?? '')) {
      submissions.attempted++;
      const { params } = request.postDataJSON();
      const tx = TransactionBuilder.fromXDR(params.transaction, networkPassphrase);
      const op = tx.operations[0];
      if (op?.type === 'invokeHostFunction' && op.func.type === 'hostFunctionTypeInvokeContract') {
        // This SDK decodes the host function as a plain object: { type, invokeContract: { functionName, args } }.
        const call = op.func.invokeContract;
        const name = new TextDecoder().decode(call.functionName.bytes);
        if (name === 'play') playedRevisions.push(BigInt(scValToNative(call.args[2])));
      }
    }
  });
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const { url } = message.location();
    if (/^http:\/\/127\.0\.0\.1:4174\/.*favicon\.ico(?:\?.*)?$/.test(url) && /\b404\b/.test(message.text())) return;
    browserErrors.push(redact(message.text()));
  });
  page.on('pageerror', error => browserErrors.push(redact(error.message)));
  await page.addInitScript(value => { window.__E2E_SECRET__ = value; }, secret);

  async function step(name: string, run: () => Promise<void>) {
    return test.step(name, async () => {
      try { await run(); console.log(`PASS ${name}`); }
      catch (error) {
        const path = info.outputPath(`${name}.png`);
        try {
          await page.screenshot({ path, fullPage: true, timeout: 5_000 });
          console.log(`FAIL ${name}: ${path}`);
        } catch { console.log(`FAIL ${name}: screenshot unavailable`); }
        throw error;
      }
    });
  }

  const controls = async (enabled: boolean) => {
    await expect(cards).toHaveCount(3);
    const ids = await cards.evaluateAll(nodes => nodes.map(node => Number(node.getAttribute('data-card'))));
    expect(new Set(ids).size).toBe(3);
    expect(ids.every(id => Number.isInteger(id) && id >= 0 && id <= 6)).toBe(true);
    for (const button of await cards.all()) {
      if (enabled) await expect(button).toBeEnabled();
      else await expect(button).toBeDisabled();
    }
  };
  async function connect(fromIntro = false) {
    if (fromIntro) {
      await intro.getByRole('button', { name: 'Conectar Varial' }).click();
    } else {
      await open('wallet');
      await page.locator('#connect').click();
    }
    await expect(intro).toBeHidden();
    await expect(banner).toHaveText('Billetera conectada.');
    await controls(true);
  }
  async function numericStat(id: string) {
    const stat = page.locator(`#${id}`);
    await expect(stat).toBeVisible();
    await expect(stat).toHaveText(/^\d+$/);
    return Number(await stat.textContent());
  }
  const playCard = page.locator('#play-card');
  async function selectCard(index: number) {
    await trail(index).click();
    await expect(trail(index)).toHaveAttribute('aria-pressed', 'true');
    await expect(playCard).toBeEnabled();
  }
  async function play(index: number) {
    const marker = page.locator('[data-marker]');
    const previous = Number(await marker.getAttribute('data-step'));
    const guide = (await page.locator('#bonus-guide').textContent()) === 'Guía activa';
    const boots = (await page.locator('#bonus-boots').textContent()) !== 'Sin Botas';
    const { rev } = await readClimb();
    const playedCount = playedRevisions.length;
    if (index < 3) {
      await expect(trail(index).locator('.card-gain')).toHaveText('+' + (index + 1 + Number(boots)) + (index === 0 && !boots ? ' paso' : ' pasos'));
      await expect(trail(index).locator('.card-risk')).toHaveText(guide ? 'Riesgo de derrumbe 0 % (Guía)' : 'Riesgo de derrumbe ' + [17, 33, 50][index] + ' %');
    } else if (index === 3) await expect(trail(index).locator('.card-risk')).toHaveText('Sin riesgo');
    const previousTurns = await numericStat('turns');
    const flags = await numericStat('flags');
    const before = submissions.attempted;
    await selectCard(index);
    expect(submissions.attempted, 'selecting does not submit').toBe(before);
    await playCard.click();
    const outcome = page.locator('#banner');
    await expect(outcome).toHaveAttribute('data-tone', /^(safe|danger|summit)$/, { timeout: 60_000 });
    await controls(true);
    await expect(playCard).toBeDisabled();
    expect(submissions.attempted - before, 'RPC submissions for one card').toBe(1);
    submissions.confirmed++;
    expect(playedRevisions.slice(playedCount)).toEqual([rev]);

    const result = await banner.innerText();
    let next = previous;
    let turns = previousTurns + 1;
    if (index >= 3) {
      const prefix = ['Campamento listo', 'Guía listo', 'Borrar usado', 'Botas listas'];
      expect(result.startsWith(prefix[index - 3])).toBe(true);
      if (index === 4) {
        turns = previousTurns;
        await expect(page.locator('#bonus-guide')).toHaveText('Guía activa');
      }
      if (index === 5) {
        turns = Math.max(0, previousTurns - 1);
        await expect(page.locator('#bonus-erased')).toHaveText('Borrar usado');
      }
      if (index === 6) await expect(page.locator('#bonus-boots')).toHaveText('Botas: +1 en 3 jugadas');
    } else {
      const rollPrefix = /^Dado: ([1-6]) · /;
      expect(result).toMatch(rollPrefix);
      const roll = Number(result.match(rollPrefix)?.[1]);
      const slide = !guide && roll <= index + 1;
      next = slide ? Math.max(0, previous - Number(index === 2)) : Math.min(12, previous + index + 1 + Number(boots));
    }
    const summit = next === 12;
    if (summit) {
      expect(result).toContain(`¡Cumbre en ${turns} turnos! Plantaste tu bandera #${flags + 1}`);
      await expect(outcome).toHaveAttribute('data-tone', 'summit');
    }
    const step = next;
    await expect(page.locator('#flags')).toHaveText(String(flags + Number(summit)));
    await expect(page.locator('#turns')).toHaveText(String(summit ? 0 : turns));
    await expect(page.locator('#camp')).toHaveText(camps[Math.floor(step / 2)]);
    await expect(page.locator('#step-count')).toHaveText(`Paso ${step} de 12`);
    await expect(marker).toHaveAttribute('data-step', String(step));
    return summit;
  }

  try {
    await step('01-connect-language-theme', async () => {
      await page.goto('./');
      await expect(intro).toBeVisible();
      const ranking = intro.getByRole('button', { name: /Ranking.*diez mejores/ });
      await ranking.click();
      await expect(page.locator('#panel-ranking')).toBeVisible();
      await page.locator('#ranking-back').click();
      await expect(ranking).toBeFocused();
      await expect(intro).toBeVisible();
      await expect(page.locator('#address')).toBeHidden();
      await controls(false);
      await expect(intro.getByRole('heading', { name: 'Sube el Chirripó' })).toBeVisible();
      await expect(intro.getByRole('button', { name: 'Conectar Varial' })).toBeVisible();
      const cards = intro.getByRole('button', { name: /Las cartas.*7 cartas/ });
      await cards.focus();
      await expect(cards).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('#catalogue')).toBeVisible();
      await page.locator('.menu [data-destination="home"]').click();
      await expect(intro).toBeVisible();
      await expect(page.locator('#catalogue')).toBeHidden();
      const root = page.locator('html');
      const darkTheme = page.locator('#theme-dark');
      const lightTheme = page.locator('#theme-light');
      const motion = page.locator('#motion');
      const sound = page.locator('#sound');
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const rules = intro.getByRole('button', { name: 'Cómo jugar' });
      await rules.focus();
      await page.keyboard.press('Enter');
      // «Cómo se juega» now opens the Guía screen (T26.6), not a dialog.
      await expect(page.locator('#panel-help')).toBeVisible();
      await expect(page.locator('#title-help')).toHaveText('Cómo jugar');
      await expect(page.locator('.menu [data-destination="guide"]')).toHaveAttribute('aria-current', 'page');
      await page.locator('.menu [data-destination="home"]').click();
      await expect(intro).toBeVisible();
      await expect(page.locator('#panel-help')).toBeHidden();
      await expect(root).toHaveAttribute('lang', 'es');
      await connect();
      await open('options');
      await page.locator('#lang-en').click();
      await expect(root).toHaveAttribute('lang', 'en');
      await expect(banner).toHaveText('Wallet connected.');
      await expect(page.getByRole('dialog', { name: 'Options' })).toBeVisible();
      await page.locator('#lang-es').click();
      await expect(root).toHaveAttribute('lang', 'es');
      await expect(banner).toHaveText('Billetera conectada.');
      await expect(root).toHaveAttribute('data-theme', 'dark');
      await expect(darkTheme).toHaveAttribute('aria-pressed', 'true');
      await lightTheme.click();
      await expect(root).toHaveAttribute('data-theme', 'light');
      await expect(lightTheme).toHaveAttribute('aria-pressed', 'true');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(motion).toBeDisabled();
      await expect(root).toHaveAttribute('data-motion', 'reduce');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await expect(motion).toBeEnabled();
      await motion.click();
      await expect(root).toHaveAttribute('data-motion', 'reduce');
      await sound.click();
      await expect(sound).toHaveAttribute('aria-pressed', 'true');
      await page.locator('#panel-left').click();
      await expect(root).toHaveAttribute('data-panel', 'left');
      await close();
      await page.reload();
      await expect(root).toHaveAttribute('data-theme', 'light');
      await expect(lightTheme).toHaveAttribute('aria-pressed', 'true');
      await expect(root).toHaveAttribute('data-motion', 'reduce');
      await expect(root).toHaveAttribute('data-panel', 'left');
      await expect(sound).toHaveAttribute('aria-pressed', 'true');
      await expect(intro).toBeVisible();
      await connect(true);
    });
    await step('02-trails-summit-leaderboard', async () => {
      await navigate('profile');
      const initial = await numericStat('stat-turns_total');
      const rests = await numericStat('stat-rests');
      const flags = await numericStat('stat-flags');
      await navigate('game');
      let reached = false;
      let paid = 0;
      let camped = 0;
      for (let played = 0; !reached && played < 40; played++) {
        const index = await preferred();
        if (index === 3) {
          await expect(trail(3)).toContainText('+1 turno');
          camped++;
        }
        if (index !== 4 && index !== 5) paid++;
        reached = await play(index);
      }
      expect(reached, 'reach a summit in no more than 40 card plays').toBe(true);
      const summit = page.getByRole('dialog', { name: '¡Cumbre alcanzada!' });
      await expect(summit).toBeVisible();
      await expect(summit.getByRole('button', { name: 'Siguiente subida' })).toBeVisible();
      await summit.locator('[data-close]').click();
      await expect(summit).toBeHidden();
      await expect(page.locator('#intro')).toBeVisible();
      await expect(page.locator('#logout')).toBeVisible();
      const resume = page.getByRole('button', { name: 'Iniciar subida' });
      await expect(page.locator('#intro-title')).toBeFocused();
      await resume.click();
      await expect(page.locator('#step-count')).toHaveText('Paso 0 de 12');
      await controls(true);
      expect(await cards.evaluateAll(nodes => nodes.map(node => Number(node.getAttribute('data-card'))))).toEqual((await readClimb()).hand);
      await navigate('profile');
      expect(await numericStat('stat-turns_total')).toBe(initial + paid);
      expect(await numericStat('stat-rests')).toBe(rests + camped);
      expect(await numericStat('stat-flags')).toBe(flags + 1);
      await expect(page.locator('#stat-best')).toHaveText(/^\d+ turnos$/);
      const nick = `QA ${Date.now().toString(36)}`;
      const before = submissions.attempted;
      await page.locator('#nick').fill('Ñandú');
      await page.locator('#save-nick').click();
      await expect(page.locator('#nick')).toHaveAttribute('aria-invalid', 'true');
      expect(submissions.attempted).toBe(before);
      await page.locator('#nick').fill(`  ${nick}  `);
      await page.locator('#save-nick').click();
      await expect(banner).toHaveText('Apodo guardado.', { timeout: 60_000 });
      await controls(true);
      expect(submissions.attempted - before).toBe(1);
      submissions.confirmed++;
      await navigate('ranking');
      const row = page.locator('#board-rows tr').filter({ hasText: shortAddress });
      await expect(row.getByText(nick, { exact: true })).toBeVisible();
      await expect(row.getByText('Tú', { exact: true })).toBeVisible();
      await navigate('game');
    });
    await step('02b-abandon', async () => {
      const abandon = page.locator('#abandon');
      await expect(abandon).toBeDisabled();
      const opening = (await readClimb()).hand;
      await selectCard(await preferred());
      const info = page.locator('#detail-card');
      const beforeInfo = submissions.attempted;
      await info.click();
      await expect(page.locator('#panel-card')).toBeVisible();
      await close();
      await expect(info).toBeFocused();
      // S55: a click inside the details keeps them open; a click outside closes them.
      await info.click();
      await page.locator('#card-description').click();
      await expect(page.locator('#panel-card')).toBeVisible();
      await page.mouse.click(4, 4);
      await expect(page.locator('#panel-card')).toBeHidden();
      expect(submissions.attempted).toBe(beforeInfo);
      await play(await preferred());
      await expect(abandon).toBeEnabled();
      await navigate('profile');
      const falls = await numericStat('stat-falls');
      const flags = await numericStat('stat-flags');
      const best = await page.locator('#stat-best').innerText();
      await navigate('game');
      const before = submissions.attempted;
      await abandon.click();
      const confirmation = page.getByRole('dialog', { name: 'Abandonar subida' });
      await expect(confirmation).toContainText('misma primera mano');
      await close();
      expect(submissions.attempted).toBe(before);
      await abandon.click();
      await confirmation.getByRole('button', { name: 'Abandonar subida' }).click();
      await expect(banner).toHaveText('Volviste al inicio. Puedes empezar otra subida.', { timeout: 60_000 });
      await controls(true);
      expect(submissions.attempted - before).toBe(1);
      submissions.confirmed++;
      await expect(abandon).toBeDisabled();
      await expect(page.locator('#step-count')).toHaveText('Paso 0 de 12');
      expect((await readClimb()).hand).toEqual(opening);
      await navigate('profile');
      expect(await numericStat('stat-falls')).toBe(falls + 1);
      expect(await numericStat('stat-flags')).toBe(flags);
      await expect(page.locator('#stat-best')).toHaveText(best);
      await navigate('game');
    });
    await step('03-flag', async () => {
      const mapFlag = page.locator('#route .flag-icon');
      const save = page.locator('#save-flag');
      await navigate('profile');
      const current = Number(await page.locator('input[name="flag-style"]:checked').inputValue());
      const style = (current + 1) % 6;
      const radio = page.locator(`input[name="flag-style"][value="${style}"]`);
      const fill = await radio.locator('..').locator('svg path').first().getAttribute('fill');
      expect(fill).not.toBeNull();
      await expect(mapFlag.locator('path').first()).not.toHaveAttribute('fill', fill!);
      const before = submissions.attempted;
      await radio.check();
      await save.click();
      await expect(banner).toHaveText('Bandera guardada.', { timeout: 60_000 });
      await controls(true);
      expect(submissions.attempted - before).toBe(1);
      submissions.confirmed++;
      await expect(mapFlag).toBeVisible();
      await expect(mapFlag.locator('path').first()).toHaveAttribute('fill', fill!);
      await navigate('profile');
      await expect(radio).toBeChecked();
      await expect(save).toBeDisabled();
      await navigate('game');
    });
    await step('04-rejected', async () => {
      const before = submissions.attempted;
      const turns = await numericStat('turns');
      await page.evaluate(() => { window.__E2E_REJECT_NEXT__ = true; });
      await selectCard(await preferred());
      await playCard.click();
      await expect(banner).toHaveText('Rechazaste la firma en Varial. No se envió la transacción.');
      await controls(true);
      await expect(page.locator('#turns')).toHaveText(String(turns));
      expect(submissions.attempted).toBe(before);
    });
    await step('05-wrong-network', async () => {
      const before = submissions.attempted;
      await page.evaluate(mainnet => { window.__E2E_NETWORK__ = mainnet; }, Networks.PUBLIC);
      await selectCard(await preferred());
      await playCard.click();
      await expect(banner).toHaveText('Cambia a Testnet en Varial para jugar.');
      for (const button of await cards.all()) await expect(button).toBeDisabled();
      expect(submissions.attempted).toBe(before);
      await page.evaluate(() => { delete window.__E2E_NETWORK__; });
      await open('wallet');
      await page.locator('#refresh').click();
      await controls(true);
    });
    await step('05b-left-panel', async () => {
      // S58: the hand keeps the same centre when the stats move to the left rail.
      const centre = async () => {
        const box = (await page.locator('.dock').boundingBox())!;
        const hand = (await page.locator('#hand').boundingBox())!;
        return [box.x + box.width / 2, hand.x + hand.width / 2];
      };
      const top = await centre();
      await open('options');
      await page.locator('#panel-left').click();
      await close();
      const left = await centre();
      const stats = (await page.locator('.stats').boundingBox())!;
      const dock = (await page.locator('.dock').boundingBox())!;
      expect(Math.abs(left[0] - top[0]), 'dock centre shift').toBeLessThanOrEqual(1);
      expect(Math.abs(left[1] - top[1]), 'hand centre shift').toBeLessThanOrEqual(1);
      expect(dock.x, 'dock must not cover the left rail').toBeGreaterThanOrEqual(stats.x + stats.width);
      await open('options');
      await page.locator('#panel-top').click();
      await close();
    });
    await step('06-mobile', async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await open('options');
      await expect(page.locator('#panel-left')).toBeHidden();
      await close();
      await play(await preferred());
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, 'horizontal overflow in CSS pixels').toBeLessThanOrEqual(0);
      // S57: a visible way out in the header disconnects without opening the wallet panel.
      const logout = page.locator('#logout');
      await expect(logout).toBeVisible();
      await expect(logout).toHaveAccessibleName('Desconectar');
      const beforeLogout = submissions.attempted;
      await logout.click();
      await expect(intro).toBeVisible();
      await expect(logout).toBeHidden();
      expect(submissions.attempted).toBe(beforeLogout);
    });
  } finally {
    console.log(`E2E: ${((Date.now() - started) / 1000).toFixed(1)} s; ${submissions.attempted} submissions, ${submissions.confirmed} confirmations`);
    await step('browser-errors', async () => {
      expect(browserErrors, 'Unexpected browser errors').toEqual([]);
    });
  }
});
