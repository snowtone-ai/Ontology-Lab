import { defineConfig } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

const port = 4178;
export default defineConfig({
  testDir: './test/browser',
  outputDir: 'output/playwright/results',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:' + port, channel: process.env.LAB_BROWSER ?? 'chrome', viewport: { width: 1440, height: 960 },
    screenshot: 'only-on-failure', trace: 'retain-on-failure', reducedMotion: 'reduce' },
  webServer: { command: 'node server/main.js', url: 'http://127.0.0.1:' + port, reuseExistingServer: false,
    env: { LAB_PORT: String(port), LAB_DB: join('output', 'playwright', randomUUID(), 'lab.sqlite'), LAB_GEMINI_FREE_VERIFIED: '0' } },
});
