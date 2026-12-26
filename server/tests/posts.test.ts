import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { env } from '../src/env';
import { PNG, createPost, resetDb, signedInUser } from './helpers';

beforeEach(resetDb);

const stored = (imageId: string) => fs.existsSync(path.join(env.uploadDir, imageId));
const MISSING = '00000000-0000-4000-8000-000000000000';

describe('create post', () => {
  it('stores the image and returns the document shape the pages read', async () => {
    const { agent, id } = await signedInUser({ name: 'Asha Rao' });
    const post = await createPost(agent, { caption: 'Sunset at the ghat', tags: ' art, , learn ' });

    expect(post).toMatchObject({
      caption: 'Sunset at the ghat',
      location: 'Delhi',
      tags: ['art', 'learn'],
      likes: [],
      user: { $id: id, name: 'Asha Rao' },
    });
    expect(post.$createdAt).toBeTruthy();
    expect(post.user.email).toBeUndefined();
    expect(post.imageUrl).toBe(`/api/uploads/${post.imageId}`);
    expect(stored(post.imageId)).toBe(true);

    const image = await agent.get(post.imageUrl);
    expect(image.status).toBe(200);
    expect(image.headers['content-type']).toBe('image/png');
  });

  it('requires an image', async () => {
    const { agent } = await signedInUser();
    const res = await agent
      .post('/api/posts')
      .field('caption', 'A caption long enough')
      .field('location', 'Delhi');
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/image/i);
  });

  it('rejects non-image uploads', async () => {
    const { agent } = await signedInUser();
    const res = await agent
      .post('/api/posts')
      .field('caption', 'A caption long enough')
      .field('location', 'Delhi')
      .attach('file', Buffer.from('<script>alert(1)</script>'), {
        filename: 'x.html',
        contentType: 'text/html',
      });
    expect(res.status).toBe(400);
  });

  it('rejects a file that claims to be a PNG but is not one', async () => {
    const { agent } = await signedInUser();
    const before = fs.readdirSync(env.uploadDir).length;
    const res = await agent
      .post('/api/posts')
      .field('caption', 'A caption long enough')
      .field('location', 'Delhi')
      .attach('file', Buffer.from('<svg onload="alert(1)"/>'), {
        filename: 'photo.png',
        contentType: 'image/png',
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Only PNG and JPG images are allowed');
    expect(fs.readdirSync(env.uploadDir).length).toBe(before);
  });

  it('rejects an invalid caption and does not leave the uploaded file behind', async () => {
    const { agent } = await signedInUser();
    const before = fs.readdirSync(env.uploadDir).length;
    const res = await agent
      .post('/api/posts')
      .field('caption', 'hi')
      .field('location', 'Delhi')
      .attach('file', PNG, { filename: 'photo.png', contentType: 'image/png' });

    expect(res.status).toBe(400);
    expect(fs.readdirSync(env.uploadDir).length).toBe(before);
    expect(await prisma.post.count()).toBe(0);
  });
});

describe('read posts', () => {
  it('recent returns newest first, capped at 20', async () => {
    const { agent } = await signedInUser();
    for (let i = 1; i <= 21; i++) await createPost(agent, { caption: `Post number ${i}` });

    const res = await agent.get('/api/posts/recent');
    expect(res.status).toBe(200);
    expect(res.body.documents).toHaveLength(20);
    expect(res.body.documents[0].caption).toBe('Post number 21');
  });

  it('pages through the feed five at a time with the last id as cursor, without repeats', async () => {
    const { agent } = await signedInUser();
    for (let i = 1; i <= 12; i++) await createPost(agent, { caption: `Post number ${i}` });

    const seen: string[] = [];
    let cursor: string | undefined;
    const sizes: number[] = [];
    for (let page = 0; page < 5; page++) {
      const res = await agent.get('/api/posts').query(cursor ? { cursor } : {});
      expect(res.status).toBe(200);
      sizes.push(res.body.documents.length);
      if (res.body.documents.length === 0) break;
      seen.push(...res.body.documents.map((p: { $id: string }) => p.$id));
      cursor = res.body.documents.at(-1).$id;
    }

    expect(sizes).toEqual([5, 5, 2, 0]);
    expect(new Set(seen).size).toBe(12);
  });

  it('searches captions case-insensitively and treats % and _ literally', async () => {
    const { agent } = await signedInUser();
    await createPost(agent, { caption: 'Sunset at the beach' });
    await createPost(agent, { caption: 'Morning coffee' });
    await createPost(agent, { caption: '100% cotton shirt' });

    const sunset = await agent.get('/api/posts/search').query({ q: 'SUNSET' });
    expect(sunset.body.documents.map((p: { caption: string }) => p.caption)).toEqual([
      'Sunset at the beach',
    ]);
    const percent = await agent.get('/api/posts/search').query({ q: '%' });
    expect(percent.body.documents).toHaveLength(1);
    const empty = await agent.get('/api/posts/search').query({ q: '   ' });
    expect(empty.body.documents).toEqual([]);
  });

  it('gets one post by id and 404s for unknown or malformed ids', async () => {
    const { agent } = await signedInUser();
    const post = await createPost(agent);

    expect((await agent.get(`/api/posts/${post.$id}`)).body.$id).toBe(post.$id);
    expect((await agent.get(`/api/posts/${MISSING}`)).status).toBe(404);
    expect((await agent.get('/api/posts/not-a-uuid')).status).toBe(404);
  });
});

describe('edit post', () => {
  it('updates text fields and keeps the image when no file is sent', async () => {
    const { agent } = await signedInUser();
    const post = await createPost(agent);

    const res = await agent
      .patch(`/api/posts/${post.$id}`)
      .field('caption', 'An edited caption')
      .field('location', 'Mumbai')
      .field('tags', 'new');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      caption: 'An edited caption',
      location: 'Mumbai',
      tags: ['new'],
      imageId: post.imageId,
    });
    expect(stored(post.imageId)).toBe(true);
  });

  it('replaces the image and deletes the old file', async () => {
    const { agent } = await signedInUser();
    const post = await createPost(agent);

    const res = await agent
      .patch(`/api/posts/${post.$id}`)
      .field('caption', 'An edited caption')
      .field('location', 'Mumbai')
      .attach('file', PNG, { filename: 'new.png', contentType: 'image/png' });

    expect(res.status).toBe(200);
    expect(res.body.imageId).not.toBe(post.imageId);
    expect(stored(res.body.imageId)).toBe(true);
    expect(stored(post.imageId)).toBe(false);
  });

  it("refuses to edit someone else's post and discards their upload", async () => {
    const owner = await signedInUser();
    const other = await signedInUser();
    const post = await createPost(owner.agent);
    const before = fs.readdirSync(env.uploadDir).length;

    const res = await other.agent
      .patch(`/api/posts/${post.$id}`)
      .field('caption', 'Hijacked caption')
      .field('location', 'Nowhere')
      .attach('file', PNG, { filename: 'new.png', contentType: 'image/png' });

    expect(res.status).toBe(403);
    expect(fs.readdirSync(env.uploadDir).length).toBe(before);
    expect((await owner.agent.get(`/api/posts/${post.$id}`)).body.caption).toBe(post.caption);
  });
});

describe('delete post', () => {
  it("removes the post, its image and everyone's likes and saves", async () => {
    const owner = await signedInUser();
    const fan = await signedInUser();
    const post = await createPost(owner.agent);
    await fan.agent.put(`/api/posts/${post.$id}/like`);
    await fan.agent.put(`/api/posts/${post.$id}/save`);

    const res = await owner.agent.delete(`/api/posts/${post.$id}`);

    expect(res.status).toBe(204);
    expect((await owner.agent.get(`/api/posts/${post.$id}`)).status).toBe(404);
    expect(stored(post.imageId)).toBe(false);
    expect(await prisma.like.count()).toBe(0);
    expect(await prisma.save.count()).toBe(0);
  });

  it("refuses to delete someone else's post", async () => {
    const owner = await signedInUser();
    const other = await signedInUser();
    const post = await createPost(owner.agent);

    expect((await other.agent.delete(`/api/posts/${post.$id}`)).status).toBe(403);
    expect(stored(post.imageId)).toBe(true);
  });
});

describe('likes and saves', () => {
  it('like and unlike are idempotent and return the updated post', async () => {
    const owner = await signedInUser();
    const fan = await signedInUser();
    const post = await createPost(owner.agent);

    await fan.agent.put(`/api/posts/${post.$id}/like`);
    const liked = await fan.agent.put(`/api/posts/${post.$id}/like`);
    expect(liked.status).toBe(200);
    expect(liked.body.likes).toEqual([{ $id: fan.id }]);

    const me = await fan.agent.get('/api/auth/me');
    expect(me.body.liked.map((p: { $id: string }) => p.$id)).toEqual([post.$id]);

    await fan.agent.delete(`/api/posts/${post.$id}/like`);
    const unliked = await fan.agent.delete(`/api/posts/${post.$id}/like`);
    expect(unliked.status).toBe(200);
    expect(unliked.body.likes).toEqual([]);
  });

  it('liking does not reorder the feed', async () => {
    const { agent } = await signedInUser();
    const older = await createPost(agent, { caption: 'The older post' });
    await createPost(agent, { caption: 'The newer post' });

    await agent.put(`/api/posts/${older.$id}/like`);

    const feed = await agent.get('/api/posts');
    expect(feed.body.documents[0].caption).toBe('The newer post');
  });

  it('save and unsave are idempotent and show up on me and in the saved list', async () => {
    const owner = await signedInUser();
    const fan = await signedInUser();
    const post = await createPost(owner.agent);

    const first = await fan.agent.put(`/api/posts/${post.$id}/save`);
    const second = await fan.agent.put(`/api/posts/${post.$id}/save`);
    expect(first.status).toBe(200);
    expect(second.body.$id).toBe(first.body.$id);
    expect(first.body.post.$id).toBe(post.$id);

    const me = await fan.agent.get('/api/auth/me');
    expect(me.body.save).toEqual([{ $id: first.body.$id, post: { $id: post.$id } }]);
    const saved = await fan.agent.get('/api/users/me/saved');
    expect(saved.body.documents.map((p: { $id: string }) => p.$id)).toEqual([post.$id]);
    expect((await owner.agent.get('/api/users/me/saved')).body.documents).toEqual([]);

    expect((await fan.agent.delete(`/api/posts/${post.$id}/save`)).status).toBe(204);
    expect((await fan.agent.delete(`/api/posts/${post.$id}/save`)).status).toBe(204);
    expect((await fan.agent.get('/api/auth/me')).body.save).toEqual([]);
  });

  it('liking or saving a post that does not exist is a 404', async () => {
    const { agent } = await signedInUser();
    expect((await agent.put(`/api/posts/${MISSING}/like`)).status).toBe(404);
    expect((await agent.put(`/api/posts/${MISSING}/save`)).status).toBe(404);
  });
});
