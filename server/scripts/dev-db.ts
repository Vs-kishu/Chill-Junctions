import { execSync } from 'node:child_process';
import path from 'node:path';
import { localDatabaseUrl, startLocalPostgres, stopLocalPostgres } from './local-postgres';

/**
 * `npm run db` — local development database. Data lives in server/.pgdata and
 * survives restarts. Leave it running in its own terminal; Ctrl+C stops it.
 */

const dir = path.resolve('.pgdata');
const port = 5433;
const url = localDatabaseUrl(port, 'chilljunction');

await startLocalPostgres(dir, port);
// Creates the database on first run and applies any new migrations.
execSync('npx prisma migrate deploy', {
  env: { ...process.env, DATABASE_URL: url },
  stdio: 'inherit',
});
console.log(`\nPostgres is running: ${url}\nPress Ctrl+C to stop.`);

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  await stopLocalPostgres(dir);
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
setInterval(() => {}, 1 << 30);
