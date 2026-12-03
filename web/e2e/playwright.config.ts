import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:4174';
const baseURL = `${origin}/sube-el-chirripo/`;

export default defineConfig({
  testDir: '.',
  testMatch: 'play.spec.ts',
  outputDir: 'results/artifacts',
  workers: 1,
  retries: 0,
  timeout: 12 * 60_000,
  expect: { timeout: 15_000 },
  use: { baseURL, actionTimeout: 15_000, trace: 'off', video: 'off' },
  webServer: process.env.E2E_SECRET ? {
    command: 'vite preview --mode e2e --outDir dist-e2e --host 127.0.0.1 --port 4174 --strictPort',
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    url: baseURL,
    reuseExistingServer: false,
    env: { E2E_SECRET: '' },
  } : undefined,
});
