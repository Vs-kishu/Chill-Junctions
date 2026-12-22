import path from 'node:path';
import { isRunning, stopLocalPostgres } from './local-postgres';

/** `npm run db:stop` — stops the development database if it was left running. */

const dir = path.resolve('.pgdata');

if (await isRunning(dir)) {
  await stopLocalPostgres(dir);
  console.log('Postgres stopped.');
} else {
  console.log('Postgres is not running.');
}
