import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startLocalPostgres, stopLocalPostgres } from '../scripts/local-postgres';
import { TEST_DATABASE_URL, TEST_PG_PORT } from '../vitest.config';

const dir = path.join(os.tmpdir(), 'chilljunction-test-pg');

export default async function setup() {
  const useLocal = !process.env.TEST_DATABASE_URL;

  if (useLocal) {
    // A run that was killed can leave its server behind; start from nothing every time.
    await stopLocalPostgres(dir);
    fs.rmSync(dir, { recursive: true, force: true });
    await startLocalPostgres(dir, TEST_PG_PORT);
  }

  const teardown = async () => {
    if (!useLocal) return;
    await stopLocalPostgres(dir);
    fs.rmSync(dir, { recursive: true, force: true });
  };

  try {
    // Creates the test database and its tables.
    execSync('npx prisma migrate deploy', {
      env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
      stdio: 'pipe',
    });
  } catch (error) {
    await teardown();
    throw error;
  }

  return teardown;
}
