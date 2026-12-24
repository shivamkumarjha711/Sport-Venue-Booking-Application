import { app } from './app.js';
import { config, db } from './core.js';
import pino from 'pino';

const log = pino();
await db.$connect();
const server = app.listen(config.PORT, '0.0.0.0', () => log.info({ port: config.PORT }, 'PlaySlot API listening'));
let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async error => {
    await db.$disconnect();
    process.exit(error ? 1 : 0);
  });
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
