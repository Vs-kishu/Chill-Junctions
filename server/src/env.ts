import 'dotenv/config';
import path from 'node:path';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

const nodeEnv = process.env.NODE_ENV ?? 'development';
const sameSite = (process.env.COOKIE_SAMESITE ?? 'lax').toLowerCase();
if (sameSite !== 'lax' && sameSite !== 'none' && sameSite !== 'strict') {
  throw new Error('COOKIE_SAMESITE must be lax, strict or none');
}

export const env = {
  isProd: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  /** Prefix for image URLs. Empty when the frontend reaches the API on its own origin. */
  publicUrl: (process.env.PUBLIC_URL ?? '').replace(/\/+$/, ''),
  cookieSameSite: sameSite as 'lax' | 'none' | 'strict',
  uploadDir: path.resolve(process.env.UPLOAD_DIR ?? 'uploads'),
};
