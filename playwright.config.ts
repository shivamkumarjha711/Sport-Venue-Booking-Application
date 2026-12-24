import { defineConfig } from '@playwright/test';
import { loadEnvFile } from 'node:process';

for (const file of ['.env', '.env.test']) {
  try { loadEnvFile(file); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
}
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith('_test')) throw new Error('Set TEST_DATABASE_URL to an isolated database ending in _test.');
const baseURL = 'http://127.0.0.1:4173';
const apiURL = 'http://127.0.0.1:4200';

export default defineConfig({
  testDir: 'e2e',
  timeout: 65_000,
  use: { baseURL, viewport: { width: 1440, height: 1000 }, trace: 'retain-on-failure' },
  reporter: [['list'], ['html', { open: 'never' }]],
  webServer: [
    { command: 'npm run dev -w backend', url: apiURL + '/api/v1/ready', env: {
      DATABASE_URL: url, APP_ORIGIN: baseURL, PORT: '4200', NODE_ENV: 'test', COOKIE_SECURE: 'false', CANCELLATION_MINUTES: '60',
    }, timeout: 45_000 },
    { command: 'npm run dev -w frontend -- --port 4173 --strictPort', url: baseURL, env: { PLAY_SLOT_API_PROXY: apiURL }, timeout: 45_000 },
  ],
});
