import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { rpcUrl } from '../src/config.ts';

const rpc = new URL(rpcUrl).hostname;

test('plays, refreshes and abandons without Soroban or Varial', async ({ page }) => {
  const requests: string[] = [];
  await page.route(`https://${rpc}/**`, route => route.fulfill({ json: {} }));
  const walletCalls: string[] = [];
  await page.exposeFunction('reportTrialMessage', (message: string) => walletCalls.push(message));
  await page.addInitScript(() => {
    const post = window.postMessage.bind(window);
    window.postMessage = ((...args: Parameters<typeof post>) => {
      void (window as unknown as { reportTrialMessage(message: string): Promise<void> }).reportTrialMessage(JSON.stringify(args[0]));
      return post(...args);
    }) as typeof post;
    Math.random = () => 0.5;
  });
  await page.clock.install();
  await page.goto('./');
  const playTrial = page.getByRole('button', { name: 'Probar sin cuenta' });
  await expect(playTrial).toBeVisible({ timeout: 3000 });
  page.on('request', request => { if (new URL(request.url()).hostname === rpc) requests.push(request.url()); });
  walletCalls.length = 0;
  await playTrial.click();
  await expect(page.locator('#trial-notice')).toContainText('nada se guarda');
  const privateTabs = page.locator('.menu [data-destination="ranking"], .menu [data-destination="profile"]');
  for (const tab of await privateTabs.all()) await expect(tab).toBeHidden();
  await expect(page.locator('#time')).toBeHidden();
  for (const destination of ['home', 'cards', 'guide', 'game']) {
    await page.locator(`.menu [data-destination="${destination}"]`).click();
    await expect(page.locator('#trial-notice')).toBeVisible();
  }
  await page.locator('[data-open="options"]').click();
  await expect(page.locator('#wallet-details')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#wallet-install-notice')).toBeHidden();
  for (let turn = 1; turn <= 3; turn++) {
    await page.locator('#hand button:is([data-card="0"], [data-card="1"], [data-card="2"])').first().click();
    const step = await page.locator('#step-count').innerText();
    const banner = await page.locator('#banner-title').innerText();
    await page.locator('#play-card').click();
    await expect(page.locator('#banner-title')).not.toHaveText(banner);
    await expect(page.locator('#turns')).toHaveText(String(turn));
    await expect(page.locator('#step-count')).not.toHaveText(step);
    await expect(page.locator('#die')).toBeVisible();
  }
  await page.clock.fastForward(31_000);
  await page.locator('#abandon').click();
  await page.locator('#confirm-abandon').click();
  await expect(page.locator('#turns')).toHaveText('0');
  await expect(page.locator('#step-count')).toContainText('0');
  await page.getByRole('button', { name: 'Salir de la prueba' }).click();
  await expect(playTrial).toBeVisible();
  await expect(page.locator('#trial-notice')).toBeHidden();
  for (const tab of await privateTabs.all()) await expect(tab).toBeVisible();
  expect(requests).toEqual([]);
  expect(walletCalls).toEqual([]);

  await playTrial.click();
  await expect(page.locator('#turns')).toHaveText('0');
  await page.locator('#trial-connect').click();
  await expect(page.locator('#trial-notice')).toBeHidden();
  await expect(page.locator('#wallet-install-notice')).toBeVisible();
});

const widths = [[320, 844], [390, 844], [768, 1024], [1024, 768], [1440, 900]];
for (const [width, height] of widths) for (const theme of ['dark', 'light']) for (const lang of ['es', 'en']) {
  test(`visual ${width}×${height} ${theme} ${lang}`, async ({ page }) => {
    const folder = join(tmpdir(), 't46', `${width}-${theme}-${lang}`);
    await mkdir(folder, { recursive: true });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.route(`https://${rpc}/**`, route => route.fulfill({ json: {} }));
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => { Math.random = () => 0.5; });
    await page.goto('./');
    await page.locator('[data-open="options"]').click();
    await page.locator(`#theme-${theme}`).click();
    await page.locator(`#lang-${lang}`).click();
    await page.keyboard.press('Escape');
    const shots: Buffer[] = [];
    const snap = async (name: string) => {
      await page.evaluate(() => window.scrollTo(0, 0));
      shots.push(await page.screenshot({ path: join(folder, `${name}.png`), fullPage: true }));
      return page.evaluate(() => {
        const bounds = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
          .filter(node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden').map(node => {
            const { x, y, width, height, right, bottom } = node.getBoundingClientRect();
            return { x, y, width, height, right, bottom };
          });
        const luminance = (color: string) => color.match(/[\d.]+/g)!.slice(0, 3).map(channel => {
          const s = +channel / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        }).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
        const notice = getComputedStyle(document.querySelector('#trial-notice')!);
        const l = [luminance(notice.color), luminance(notice.backgroundColor)].sort((a, b) => b - a);
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          header: bounds('.top')[0], brand: bounds('.brand button')[0], nav: bounds('.menu')[0],
          tabs: bounds('.menu button'), controls: bounds('.session button'),
          ctas: bounds('.intro-links button'), notice: bounds('#trial-notice > *'),
          hand: bounds('#hand button'), actions: bounds('.hand-controls button'),
          contrast: (l[0] + 0.05) / (l[1] + 0.05),
        };
      });
    };
    const home = await snap('01-guest');
    await page.locator('#intro-trial').click();
    const trial = await snap('02-trial-hand');
    const playTrail = async () => {
      await page.locator('#hand button:is([data-card="0"], [data-card="1"], [data-card="2"])').first().click();
      await page.locator('#play-card').click();
    };
    await playTrail();
    const played = await snap('03-trial-play');
    for (let i = 0; i < 4 && !(await page.locator('#panel-summit').isVisible()); i++) await playTrail();
    await expect(page.locator('#panel-summit')).toBeVisible();
    await expect(page.locator('#summit-ranking')).toBeHidden();
    const summit = await snap('04-trial-summit');
    await page.locator('#next-climb').click();
    await page.locator('#header-wallet').click();
    const exited = await snap('05-guest-exited');
    const gap = (rows: typeof trial.tabs) => rows.slice(1).map((box, i) => box.x - rows[i].right);
    const minTarget = Math.min(...[...home.ctas, ...trial.tabs, ...trial.controls, ...trial.actions, trial.notice[1]].flatMap(box => [box.width, box.height]));
    const deltas = trial.tabs.map(box => Math.abs(box.width - trial.tabs[0].width));
    const headerShift = Math.max(...(['x', 'y', 'width', 'height'] as const).map(key => Math.abs(home.header[key] - trial.header[key])));
    console.log(JSON.stringify({ width, theme, lang, contrast: +trial.contrast.toFixed(2), minTarget,
      tabGaps: gap(trial.tabs), handGaps: gap(trial.hand), headerShift }));
    for (const state of [home, trial, played, summit, exited]) expect(state.overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
    expect(trial.tabs).toHaveLength(4);
    expect(trial.contrast).toBeGreaterThanOrEqual(4.5);
    for (const [i, box] of home.ctas.entries()) for (const other of home.ctas.slice(i + 1)) {
      expect(Math.max(other.x - box.right, box.x - other.right, other.y - box.bottom, box.y - other.bottom)).toBeGreaterThan(0);
    }
    expect(minTarget).toBeGreaterThanOrEqual(44);
    expect(Math.max(...deltas)).toBeLessThanOrEqual(0.1);
    for (const group of [trial.tabs, trial.hand, trial.controls, trial.notice]) {
      const gaps = gap(group);
      expect(Math.min(...gaps)).toBeGreaterThan(0);
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
    }
    expect(trial.nav.x).toBeCloseTo(home.nav.x, 0);
    expect(headerShift).toBeLessThanOrEqual(1);
    expect(trial.header).toEqual(played.header);
    expect(trial.brand).toEqual(played.brand);
    expect(home.header).toEqual(exited.header);
    expect(home.ctas).toEqual(exited.ctas);
    expect(trial.nav.right).toBeCloseTo(home.nav.right, 0);
    expect(trial.controls.at(-1)!.right).toBeLessThan(trial.header.right);
    expect(trial.brand.right).toBeLessThan(width >= 1024 ? trial.nav.x : trial.controls[0].x);
    if (width >= 1024) expect(trial.nav.right).toBeLessThan(trial.controls[0].x);

    // Contact sheet for reviewing the five original screenshots together.
    await page.setViewportSize({ width: 1550, height: 720 });
    await page.setContent(`<style>body{margin:0;display:flex;gap:8px;background:#888}img{width:300px;height:auto;align-self:start}</style>${
      shots.map(shot => `<img src="data:image/png;base64,${shot.toString('base64')}">`).join('')
    }`);
    await page.screenshot({ path: join(folder, 'contact.png'), fullPage: true });
  });
}
