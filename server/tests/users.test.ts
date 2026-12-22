import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { env } from '../src/env';
import { PNG, createPost, resetDb, signedInUser } from './helpers';

beforeEach(resetDb);

const stored = (imageId: string) => fs.existsSync(path.join(env.uploadDir, imageId));

describe('list users', () => {
  it('returns newest first, honours limit and never exposes emails or password hashes', async () => {
    const first = await signedInUser();
    await signedInUser();
    const last = await signedInUser();

    const all = await first.agent.get('/api/users');
    expect(all.status).toBe(200);
    expect(all.body.documents).toHaveLength(3);
    expect(all.body.documents[0].$id).toBe(last.id);
    expect(JSON.stringify(all.body)).not.toMatch(/example\.com|password/i);

    const limited = await first.agent.get('/api/users').query({ limit: 2 });
    expect(limited.body.documents).toHaveLength(2);
    expect((await first.agent.get('/api/users').query({ limit: 'abc' })).status).toBe(400);
  });
});

describe('user profile', () => {
  it('returns the user with their posts, newest first', async () => {
    const author = await signedInUser({ name: 'Asha Rao' });
    const viewer = await signedInUser();
    await createPost(author.agent, { caption: 'The first post' });
    await createPost(author.agent, { caption: 'The second post' });
    await createPost(viewer.agent, { caption: 'Someone else wrote this' });

    const res = await viewer.agent.get(`/api/users/${author.id}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ $id: author.id, name: 'Asha Rao' });
    expect(res.body.email).toBeUndefined();
    expect(res.body.post.map((p: { caption: string }) => p.caption)).toEqual([
      'The second post',
      'The first post',
    ]);

    const posts = await viewer.agent.get(`/api/users/${author.id}/posts`);
    expect(posts.body.documents).toHaveLength(2);
    expect((await viewer.agent.get('/api/users/not-a-uuid')).status).toBe(404);
  });
});

describe('update profile', () => {
  it('updates name and bio; the initials avatar follows the new name', async () => {
    const { agent, id } = await signedInUser({ name: 'Asha Rao' });

    const res = await agent.patch(`/api/users/${id}`).field('name', 'Asha K').field('bio', 'Hello');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'Asha K', bio: 'Hello' });
    expect(res.body.imageUrl).toBe('/api/avatars/initials?name=Asha%20K');
    expect((await agent.get('/api/auth/me')).body.bio).toBe('Hello');
  });

  it('uploads a profile photo and deletes the previous one on replacement', async () => {
    const { agent, id } = await signedInUser();

    const first = await agent
      .patch(`/api/users/${id}`)
      .field('name', 'With Photo')
      .field('bio', '')
      .attach('file', PNG, { filename: 'me.png', contentType: 'image/png' });
    expect(first.body.imageUrl).toBe(`/api/uploads/${first.body.imageId}`);
    expect(stored(first.body.imageId)).toBe(true);

    const second = await agent
      .patch(`/api/users/${id}`)
      .field('name', 'With Photo')
      .field('bio', '')
      .attach('file', PNG, { filename: 'me2.png', contentType: 'image/png' });
    expect(stored(second.body.imageId)).toBe(true);
    expect(stored(first.body.imageId)).toBe(false);
  });

  it("refuses to update someone else's profile", async () => {
    const victim = await signedInUser({ name: 'Original Name' });
    const attacker = await signedInUser();

    const res = await attacker.agent
      .patch(`/api/users/${victim.id}`)
      .field('name', 'Hacked')
      .field('bio', 'x');

    expect(res.status).toBe(403);
    expect((await victim.agent.get('/api/auth/me')).body.name).toBe('Original Name');
  });

  it('rejects a too-short name', async () => {
    const { agent, id } = await signedInUser();
    const res = await agent.patch(`/api/users/${id}`).field('name', 'A').field('bio', '');
    expect(res.status).toBe(400);
  });
});

describe('avatars', () => {
  it('serves an svg with escaped initials and no session required', async () => {
    const { agent } = await signedInUser();
    const res = await agent.get('/api/avatars/initials').query({ name: '<script> rao' });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/svg\+xml/);
    expect(res.body.toString()).not.toMatch(/<script/i);
  });
});
