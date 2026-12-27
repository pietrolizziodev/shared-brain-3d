import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// Some machines come with a browser already installed; everywhere else: npx playwright install chromium
const executablePath = process.env.CHROMIUM_PATH || ['/opt/pw-browsers/chromium'].find(existsSync);
const { defaultBrowserType: _, ...phone } = devices['Pixel 7'];

export default defineConfig({
  testDir: 'test',
  testMatch: '*.spec.mjs',
  fullyParallel: true,
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4199',
    // Without a UTF-8 locale Chromium cannot open "Café bike.md".
    launchOptions: { ...(executablePath && { executablePath }), env: { ...process.env, LC_ALL: 'C.UTF-8' } },
  },
  projects: [
    { name: 'desktop', testIgnore: '*phone*', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', testMatch: '*phone*', use: phone },
  ],
  webServer: { command: 'node bin/shared-brain-3d.mjs --port 4199', url: 'http://127.0.0.1:4199', reuseExistingServer: false },
});
