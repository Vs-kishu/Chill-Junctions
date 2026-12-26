import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { HttpError, idParam } from '../errors.js';
import { currentUserId } from '../middleware/auth.js';
import { listDoc, postDoc, postInclude, userDoc } from '../serialize.js';
import { imageUrlFor, removeImage, withImage } from '../storage.js';

const listQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(100) });

const profileBody = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100),
  bio: z.string().trim().max(2200).default(''),
});

const newestFirst = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];

export const usersRouter = Router();

usersRouter.get('/', async (req, res) => {
  const { limit } = listQuery.parse(req.query);
  const users = await prisma.user.findMany({ orderBy: newestFirst, take: limit });
  res.json(listDoc(users.map((user) => userDoc(user))));
});

/** The signed-in user's saved posts in one query (most recently saved first). */
usersRouter.get('/me/saved', async (req, res) => {
  const saves = await prisma.save.findMany({
    where: { userId: currentUserId(req) },
    orderBy: { createdAt: 'desc' },
    include: { post: { include: postInclude } },
  });
  res.json(listDoc(saves.map((save) => postDoc(save.post))));
});

usersRouter.get('/:id', async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: idParam(req.params.id) },
    include: { posts: { orderBy: newestFirst, include: postInclude } },
  });
  if (!user) throw new HttpError(404, 'User not found');
  res.json({ ...userDoc(user), post: user.posts.map(postDoc) });
});

usersRouter.get('/:id/posts', async (req, res) => {
  const posts = await prisma.post.findMany({
    where: { userId: idParam(req.params.id) },
    orderBy: newestFirst,
    include: postInclude,
  });
  res.json(listDoc(posts.map(postDoc)));
});

usersRouter.patch(
  '/:id',
  ...withImage(async (req, res) => {
    const id = idParam(req.params.id);
    if (id !== currentUserId(req)) throw new HttpError(403, 'This is not your profile');
    const body = profileBody.parse(req.body);

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) throw new HttpError(404, 'User not found');

    const user = await prisma.user.update({
      where: { id },
      data: {
        name: body.name,
        bio: body.bio,
        ...(req.file
          ? { imageId: req.file.filename, imageUrl: imageUrlFor(req.file.filename) }
          : {}),
      },
    });
    if (req.file) await removeImage(existing.imageId);
    res.json(userDoc(user, { withEmail: true }));
  })
);
