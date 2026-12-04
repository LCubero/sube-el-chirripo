import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4175/sube-el-chirripo/';
export default defineConfig({
  testDir: '.',
  testMatch: 'trial.spec.ts',
  outputDir: join(tmpdir(), 't46', 'playwright'),
  workers: 1,
  use: { baseURL, reducedMotion: 'reduce' },
  webServer: {
    command: 'vite preview --host 127.0.0.1 --port 4175 --strictPort',
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    url: baseURL,
  },
});
