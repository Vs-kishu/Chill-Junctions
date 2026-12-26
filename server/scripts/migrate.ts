import { execSync } from 'node:child_process';
import fs from 'node:fs';
import dotenv from 'dotenv';

/**
 * `npm run migrate` applies pending migrations to the database in .env.
 * `npm run migrate -- .env.production` uses that file instead (for the live database).
 *
 * Hosted Postgres (Neon, Supabase, ...) gives a pooled URL for the app and a
 * direct one for schema changes. Migrations need the direct connection, so
 * DIRECT_URL is used when it is set and DATABASE_URL otherwise.
 */

// On a hosting platform there is no .env: the variables are already in the environment.
const explicit = process.argv[2];
const file = explicit ?? '.env';
if (explicit && !fs.existsSync(file)) {
  console.error(`${file} not found`);
  process.exit(1);
}
const vars = fs.existsSync(file) ? dotenv.parse(fs.readFileSync(file)) : {};
const env = explicit ? vars : { ...vars, ...process.env };
const url = env.DIRECT_URL || env.DATABASE_URL;
if (!url) {
  console.error('Set DIRECT_URL or DATABASE_URL');
  process.exit(1);
}

console.log(`Applying migrations to ${new URL(url).host}`);
execSync('npx prisma migrate deploy', {
  env: { ...process.env, DATABASE_URL: url },
  stdio: 'inherit',
});
