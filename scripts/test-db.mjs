import { spawnSync } from 'node:child_process';
import { loadEnvFile } from 'node:process';

for (const file of ['.env', '.env.test']) {
  try { loadEnvFile(file); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL must name an isolated database ending in _test.');
if (url === process.env.DATABASE_URL) throw new Error('Use a separate database for development and tests.');
const env = { ...process.env, DATABASE_URL: url };
const tasks = process.argv.includes('--seed') ? ['db:deploy', 'db:seed'] : ['db:deploy'];
for (const script of tasks) {
  const result = spawnSync(process.execPath, [process.env.npm_execpath, 'run', script], { env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
