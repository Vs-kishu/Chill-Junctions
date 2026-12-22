import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

/**
 * A real Postgres from the embedded-postgres npm package, for machines with no
 * Postgres installed. Used by `npm run db` and by the test suite; production
 * uses whatever DATABASE_URL points at.
 *
 * The package is only used to create the data directory. Starting and stopping
 * go through pg_ctl, because the package stops the server on Windows with a
 * forced kill, which can leave a worker process holding the port.
 */

const USER = 'postgres';
const PASSWORD = 'postgres';

async function pgCtlPath(): Promise<string> {
  const platform = os.platform() === 'win32' ? 'windows' : os.platform();
  const binaries = await import(`@embedded-postgres/${platform}-${os.arch()}`);
  return binaries.pg_ctl;
}

function run(command: string, args: string[]): Promise<number> {
  return new Promise((resolve, reject) => {
    // stdio is ignored: a started server inherits the handles and would keep them open.
    const child = spawn(command, args, { stdio: 'ignore' });
    child.on('error', reject);
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

export function localDatabaseUrl(port: number, database: string) {
  return `postgresql://${USER}:${PASSWORD}@localhost:${port}/${database}`;
}

export async function isRunning(dir: string) {
  if (!fs.existsSync(path.join(dir, 'PG_VERSION'))) return false;
  return (await run(await pgCtlPath(), ['status', '-D', dir])) === 0;
}

export async function stopLocalPostgres(dir: string) {
  if (await isRunning(dir)) {
    await run(await pgCtlPath(), ['stop', '-D', dir, '-m', 'fast', '-w']);
  }
}

/** Starts Postgres on `port` with its data in `dir`, creating the data directory on first use. */
export async function startLocalPostgres(dir: string, port: number) {
  if (await isRunning(dir)) return;

  if (!fs.existsSync(path.join(dir, 'PG_VERSION'))) {
    const pg = new EmbeddedPostgres({
      databaseDir: dir,
      user: USER,
      password: PASSWORD,
      port,
      persistent: true,
      onLog: () => {},
      onError: () => {},
    });
    await pg.initialise();
  }

  const code = await run(await pgCtlPath(), [
    'start',
    '-D',
    dir,
    '-w',
    '-l',
    path.join(dir, 'server.log'),
    '-o',
    `-p ${port} -c listen_addresses=localhost`,
  ]);
  if (code !== 0) {
    throw new Error(
      `Postgres failed to start on port ${port} (is the port in use?). See ${path.join(dir, 'server.log')}`
    );
  }
}
