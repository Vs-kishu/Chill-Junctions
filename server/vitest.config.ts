import os from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Tests run against a throwaway Postgres started in tests/global-setup.ts.
// Point TEST_DATABASE_URL at an existing empty database to use that instead.
export const TEST_PG_PORT = 54329;
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  `postgresql://postgres:postgres@localhost:${TEST_PG_PORT}/chilljunction_test`;

export default defineConfig({
  test: {
    globalSetup: './tests/global-setup.ts',
    fileParallelism: false,
    hookTimeout: 120_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DATABASE_URL,
      JWT_SECRET: 'test-secret',
      UPLOAD_DIR: path.join(os.tmpdir(), 'chilljunction-test-uploads'),
      PUBLIC_URL: '',
      COOKIE_SAMESITE: 'lax',
    },
  },
});
