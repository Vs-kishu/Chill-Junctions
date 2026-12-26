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

if (nodeEnv === 'production') {
  // Anyone who knows the secret can sign in as any user.
  if ((process.env.JWT_SECRET ?? '').length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters in production');
  }
  // Hosted databases reached over the internet need TLS. (A private network may not.)
  if (!/[?&]sslmode=(require|verify-ca|verify-full)\b/.test(process.env.DATABASE_URL ?? '')) {
    console.warn('DATABASE_URL has no sslmode=require: the database connection is not encrypted');
  }
}

/**
 * Cloudinary for images, when configured: CLOUDINARY_URL as shown on the
 * Cloudinary dashboard, cloudinary://<api_key>:<api_secret>@<cloud_name>.
 */
function cloudinaryConfig() {
  const value = process.env.CLOUDINARY_URL;
  if (!value) return null;
  const match = /^cloudinary:\/\/([^:]+):([^@]+)@(.+)$/.exec(value.trim());
  if (!match) throw new Error('CLOUDINARY_URL must look like cloudinary://<api_key>:<api_secret>@<cloud_name>');
  return { api_key: match[1], api_secret: match[2], cloud_name: match[3] };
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
  // Tests always use the disk, even if a developer's .env has Cloudinary set.
  cloudinary: nodeEnv === 'test' ? null : cloudinaryConfig(),
};
