import type { Request, Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { HttpError, idParam } from '../errors.js';
import { currentUserId } from '../middleware/auth.js';
import { listDoc, postDoc, postInclude } from '../serialize.js';
import { imageUrlFor, removeImage, withImage } from '../storage.js';

const RECENT_LIMIT = 20;
const FEED_PAGE_SIZE = 5;
const SEARCH_LIMIT = 50;

const postBody = z.object({
  caption: z.string().trim().min(5, 'Minimum 5 characters.').max(2200, 'Maximum 2,200 characters.'),
  location: z.string().trim().min(1, 'This field is required').max(1000),
  tags: z.string().max(1000).default(''),
});

function parseTags(tags: string) {
  return tags
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, 30);
}

async function ownPost(req: Request) {
  const post = await prisma.post.findUnique({ where: { id: idParam(req.params.id) } });
  if (!post) throw new HttpError(404, 'Post not found');
  if (post.userId !== currentUserId(req)) throw new HttpError(403, 'This is not your post');
  return post;
}

async function sendPost(res: Response, id: string, status = 200) {
  const post = await prisma.post.findUnique({ where: { id }, include: postInclude });
  if (!post) throw new HttpError(404, 'Post not found');
  res.status(status).json(postDoc(post));
}

export const postsRouter = Router();

postsRouter.get('/recent', async (_req, res) => {
  const posts = await prisma.post.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: RECENT_LIMIT,
    include: postInclude,
  });
  res.json(listDoc(posts.map(postDoc)));
});

/** Infinite feed. `cursor` is the id of the last post of the previous page. */
postsRouter.get('/', async (req, res) => {
  const cursor = req.query.cursor === undefined ? undefined : idParam(req.query.cursor);
  const posts = await prisma.post.findMany({
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    take: FEED_PAGE_SIZE,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    include: postInclude,
  });
  res.json(listDoc(posts.map(postDoc)));
});

postsRouter.get('/search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 200) : '';
  if (!q) {
    res.json(listDoc([]));
    return;
  }
  const posts = await prisma.post.findMany({
    // % and _ are LIKE wildcards; escaped so they match themselves.
    where: { caption: { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: SEARCH_LIMIT,
    include: postInclude,
  });
  res.json(listDoc(posts.map(postDoc)));
});

postsRouter.get('/:id', async (req, res) => {
  await sendPost(res, idParam(req.params.id));
});

postsRouter.post(
  '/',
  ...withImage(async (req, res) => {
    const body = postBody.parse(req.body);
    if (!req.file) throw new HttpError(400, 'An image is required');

    const post = await prisma.post.create({
      data: {
        userId: currentUserId(req),
        caption: body.caption,
        location: body.location,
        tags: parseTags(body.tags),
        imageId: req.file.filename,
        imageUrl: imageUrlFor(req.file.filename),
      },
    });
    await sendPost(res, post.id, 201);
  })
);

postsRouter.patch(
  '/:id',
  ...withImage(async (req, res) => {
    const existing = await ownPost(req);
    const body = postBody.parse(req.body);

    await prisma.post.update({
      where: { id: existing.id },
      data: {
        caption: body.caption,
        location: body.location,
        tags: parseTags(body.tags),
        ...(req.file
          ? { imageId: req.file.filename, imageUrl: imageUrlFor(req.file.filename) }
          : {}),
      },
    });
    // Only after the row points at the new image is the old one safe to delete.
    if (req.file) await removeImage(existing.imageId);
    await sendPost(res, existing.id);
  })
);

postsRouter.delete('/:id', async (req, res) => {
  const post = await ownPost(req);
  // Likes and saves go with it (ON DELETE CASCADE).
  await prisma.post.delete({ where: { id: post.id } });
  await removeImage(post.imageId);
  res.status(204).end();
});

postsRouter.put('/:id/like', async (req, res) => {
  const key = { userId: currentUserId(req), postId: idParam(req.params.id) };
  await prisma.like.upsert({ where: { userId_postId: key }, update: {}, create: key });
  await sendPost(res, key.postId);
});

postsRouter.delete('/:id/like', async (req, res) => {
  const key = { userId: currentUserId(req), postId: idParam(req.params.id) };
  await prisma.like.deleteMany({ where: key });
  await sendPost(res, key.postId);
});

postsRouter.put('/:id/save', async (req, res) => {
  const key = { userId: currentUserId(req), postId: idParam(req.params.id) };
  const save = await prisma.save.upsert({
    where: { userId_postId: key },
    update: {},
    create: key,
  });
  res.json({ $id: save.id, post: { $id: save.postId } });
});

postsRouter.delete('/:id/save', async (req, res) => {
  const key = { userId: currentUserId(req), postId: idParam(req.params.id) };
  await prisma.save.deleteMany({ where: key });
  res.status(204).end();
});
