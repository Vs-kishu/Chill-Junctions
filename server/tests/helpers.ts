import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/db';

export const app = createApp();

export type Agent = ReturnType<typeof request.agent>;

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "saves", "likes", "posts", "users" RESTART IDENTITY CASCADE'
  );
}

// Smallest valid PNG (1x1 transparent pixel).
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

let counter = 0;

/** Signs up a fresh user and returns an agent that carries their session cookie. */
export async function signedInUser(
  overrides: Partial<Record<'name' | 'username' | 'email' | 'password', string>> = {}
) {
  counter += 1;
  const credentials = {
    name: `User ${counter}`,
    username: `user${counter}`,
    email: `user${counter}@example.com`,
    password: 'password123',
    ...overrides,
  };
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/signup').send(credentials);
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${res.text}`);
  return { agent, credentials, id: res.body.$id as string };
}

export async function createPost(
  agent: Agent,
  fields: { caption?: string; location?: string; tags?: string } = {}
) {
  const res = await agent
    .post('/api/posts')
    .field('caption', fields.caption ?? 'A caption long enough')
    .field('location', fields.location ?? 'Delhi')
    .field('tags', fields.tags ?? 'art, learn')
    .attach('file', PNG, { filename: 'photo.png', contentType: 'image/png' });
  if (res.status !== 201) throw new Error(`createPost failed: ${res.status} ${res.text}`);
  return res.body;
}
