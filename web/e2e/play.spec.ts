import { expect, test } from '@playwright/test';
import { Keypair, Networks } from '@stellar/stellar-sdk';

const camps = ['San Gerardo', 'Llano Bonito', 'Monte Sin Fe', 'Cuesta de los Arrepentidos',
  'Base Crestones', 'Valle de los Conejos', 'Cumbre del Chirripó'];
const secret = process.env.E2E_SECRET;

test('play Chirripó on Stellar Testnet', async ({ page }, info) => {
  test.skip(!secret, 'Set E2E_SECRET from the local chirripo-deployer Testnet identity to run.');
  if (!secret) return;
  let address: string;
  try { address = Keypair.fromSecret(secret).publicKey(); }
  catch { throw new Error('E2E_SECRET is not a valid Stellar secret.'); }
  const shortAddress = `${address.slice(0, 4)}…${address.slice(-4)}`;
  const banner = page.locator('#banner-title');
  const trail = (n: number) => page.locator(`[data-trail="${n}"]`);
  const trails = [trail(0), trail(1), trail(2)];
  const submissions = { attempted: 0, confirmed: 0 };
  const browserErrors: string[] = [];
  const redact = (s: string) => s.split(secret).join('[redacted]');
  const started = Date.now();
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).origin === 'https://soroban-testnet.stellar.org'
        && /"method"\s*:\s*"sendTransaction"/.test(request.postData() ?? '')) submissions.attempted++;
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
    for (const button of [...trails, page.locator('#connect'), page.locator('#refresh')]) {
      if (enabled) await expect(button).toBeEnabled();
      else await expect(button).toBeDisabled();
    }
  };
  async function connect() {
    await page.locator('#connect').click();
    await expect(page.locator('#address')).toBeVisible();
    await expect(page.locator('#address')).toHaveText(shortAddress);
    await expect(banner).toHaveText('Billetera conectada.');
    await controls(true);
  }
  async function numericStat(id: string) {
    const stat = page.locator(`#${id}`);
    await expect(stat).toBeVisible();
    await expect(stat).toHaveText(/^\d+$/);
    return Number(await stat.innerText());
  }
  async function play(index: number) {
    const previousCamp = camps.indexOf(await page.locator('#camp').innerText());
    expect(previousCamp).toBeGreaterThanOrEqual(0);
    const previousTurns = await numericStat('turns');
    const flags = await numericStat('flags');
    const before = submissions.attempted;
    await trail(index).click();
    await controls(false);
    const outcome = page.locator('#banner');
    await expect(outcome).toHaveAttribute('data-tone', /^(safe|danger|summit)$/, { timeout: 60_000 });
    await controls(true);
    // Every confirmed turn includes the roll; the banner tone identifies the outcome.
    const rollPrefix = /^Dado: ([1-6]) · /;
    await expect(banner).toHaveText(rollPrefix);
    expect(submissions.attempted - before, 'RPC submissions for one turn').toBe(1);
    submissions.confirmed++;
    const result = await banner.innerText();
    const roll = Number(result.match(rollPrefix)?.[1]);
    const slide = roll <= index + 1;
    const summit = await outcome.getAttribute('data-tone') === 'summit';
    if (summit) {
      expect(slide, 'summit requires a safe roll').toBe(false);
      expect(previousCamp + index + 1, 'camp reachable with the selected trail').toBeGreaterThanOrEqual(6);
      expect(result).toContain(`¡Cumbre en ${previousTurns + 1} turnos! Plantaste tu bandera #${flags + 1}`);
      await expect(page.locator('#flags')).toHaveText(String(flags + 1));
      await expect(page.locator('#camp')).toHaveText(camps[0]);
      await expect(page.locator('#turns')).toHaveText('0');
      const row = page.locator('#board-rows tr').filter({ hasText: shortAddress });
      await expect(row.getByText('Tú', { exact: true })).toBeVisible();
    } else {
      const camp = slide ? Math.max(0, previousCamp - Number(index === 2)) : previousCamp + index + 1;
      expect(camp, 'non-summit camp').toBeLessThan(6);
      expect(result).toContain(slide ? 'Derrumbe' : '¡Sendero seguro!');
      expect(result).toContain(camps[camp]);
      await expect(page.locator('#camp')).toHaveText(camps[camp]);
      await expect(page.locator('#turns')).toHaveText(String(previousTurns + 1));
      await expect(page.locator('#flags')).toHaveText(String(flags));
    }
    return summit;
  }

  try {
    await step('01-connect-language-theme', async () => {
      await page.goto('./');
      const root = page.locator('html');
      const theme = page.locator('#theme');
      const rules = page.locator('details').filter({ hasText: 'Cómo se juega' });
      await expect(rules.locator('summary')).toBeVisible();
      await expect(rules).toHaveJSProperty('open', false);
      await expect(root).toHaveAttribute('lang', 'es');
      await connect();
      await page.locator('#lang-en').click();
      await expect(root).toHaveAttribute('lang', 'en');
      await expect(banner).toHaveText('Wallet connected.');
      await expect(page.getByText('How to play', { exact: true })).toBeVisible();
      await page.locator('#lang-es').click();
      await expect(root).toHaveAttribute('lang', 'es');
      await expect(banner).toHaveText('Billetera conectada.');
      await expect(root).toHaveAttribute('data-theme', 'dark');
      await expect(theme).toHaveAttribute('aria-pressed', 'true');
      await theme.click();
      await expect(root).toHaveAttribute('data-theme', 'light');
      await expect(theme).toHaveAttribute('aria-pressed', 'false');
      await page.reload();
      await expect(root).toHaveAttribute('data-theme', 'light');
      await expect(theme).toHaveAttribute('aria-pressed', 'false');
      await connect();
    });
    await step('02-trails-summit-leaderboard', async () => {
      let reached = false;
      for (let i = 0; i < 40 && (i < 3 || !reached); i++) {
        reached = await play(i === 0 ? 0 : i % 2 === 0 ? 2 : 1) || reached;
      }
      expect(reached, 'reach a summit in no more than 40 turns').toBe(true);
    });
    await step('03-flag', async () => {
      const mapFlag = page.locator('#route .flag-icon');
      const save = page.locator('#save-flag');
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
      await expect(radio).toBeChecked();
      await expect(mapFlag).toBeVisible();
      await expect(mapFlag.locator('path').first()).toHaveAttribute('fill', fill!);
      await expect(save).toBeDisabled();
    });
    await step('04-rejected', async () => {
      const before = submissions.attempted;
      const turns = await numericStat('turns');
      await page.evaluate(() => { window.__E2E_REJECT_NEXT__ = true; });
      await trail(0).click();
      await expect(banner).toHaveText('Rechazaste la firma en Varial. No se envió la transacción.');
      await controls(true);
      await expect(page.locator('#turns')).toHaveText(String(turns));
      expect(submissions.attempted).toBe(before);
    });
    await step('05-wrong-network', async () => {
      const before = submissions.attempted;
      await page.evaluate(mainnet => { window.__E2E_NETWORK__ = mainnet; }, Networks.PUBLIC);
      await trail(0).click();
      await expect(banner).toHaveText('Cambia a Testnet en Varial para jugar.');
      for (const button of trails) await expect(button).toBeDisabled();
      expect(submissions.attempted).toBe(before);
      await page.evaluate(() => { delete window.__E2E_NETWORK__; });
      await page.locator('#refresh').click();
      await controls(true);
    });
    await step('06-mobile', async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await play(1);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, 'horizontal overflow in CSS pixels').toBeLessThanOrEqual(0);
    });
  } finally {
    console.log(`E2E: ${((Date.now() - started) / 1000).toFixed(1)} s; ${submissions.attempted} submissions, ${submissions.confirmed} confirmations`);
    await step('browser-errors', async () => {
      expect(browserErrors, 'Unexpected browser errors').toEqual([]);
    });
  }
});
