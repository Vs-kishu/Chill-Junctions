import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { argon2Verify } from 'hash-wasm';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { HttpError } from '../errors.js';
import { currentUserId, endSession, requireAuth, startSession } from '../middleware/auth.js';
import { postDoc, postInclude, userDoc } from '../serialize.js';

const BCRYPT_ROUNDS = env.isTest ? 4 : 12;
const GUEST_EMAIL = 'guest@chilljunction.local';

// bcrypt ignores everything past 72 bytes, so longer passwords are refused rather than truncated.
const password = z.string().min(8, 'Password must be at least 8 characters.').max(72);
const email = z.string().trim().toLowerCase().email().max(254);

const signupBody = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100),
  username: z.string().trim().min(2, 'Username must be at least 2 characters.').max(50),
  email,
  password,
});

const signinBody = z.object({ email, password: z.string().min(1).max(72) });

// Slows down password guessing and mass sign-ups from one address.
const credentialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.isTest,
  message: { message: 'Too many attempts. Please try again later.' },
});

// Compared against when the email is unknown, so both failures take the same time.
const dummyHash = bcrypt.hashSync(randomBytes(16).toString('hex'), BCRYPT_ROUNDS);

export const authRouter = Router();

authRouter.post('/signup', credentialLimiter, async (req, res) => {
  const body = signupBody.parse(req.body);
  const passwordHash = await bcrypt.hash(body.password, BCRYPT_ROUNDS);

  try {
    const user = await prisma.user.create({
      data: { name: body.name, username: body.username, email: body.email, passwordHash },
    });
    startSession(res, user.id);
    res.status(201).json(userDoc(user, { withEmail: true }));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new HttpError(409, 'That email or username is already in use.');
    }
    throw error;
  }
});

/**
 * Accounts brought over from the old Appwrite app keep Appwrite's Argon2 hash
 * (a PHC string, "$argon2id$v=19$...") until their first sign-in here.
 */
async function passwordMatches(password: string, hash: string) {
  if (hash.startsWith('$argon2')) {
    return argon2Verify({ password, hash }).catch(() => false);
  }
  return bcrypt.compare(password, hash);
}

authRouter.post('/signin', credentialLimiter, async (req, res) => {
  const body = signinBody.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  const ok = await passwordMatches(body.password, user?.passwordHash ?? dummyHash);
  if (!user || !ok) throw new HttpError(401, 'Incorrect email or password.');

  // An old Argon2 hash is replaced by a bcrypt one now that the password is known.
  if (!user.passwordHash.startsWith('$2')) {
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(body.password, BCRYPT_ROUNDS) },
    });
  }

  startSession(res, user.id);
  res.json(userDoc(user, { withEmail: true }));
});

/** One shared demo account. Its password is random and never leaves the server. */
authRouter.post('/guest', credentialLimiter, async (_req, res) => {
  const user = await prisma.user.upsert({
    where: { email: GUEST_EMAIL },
    update: {},
    create: {
      name: 'Guest',
      username: 'guest',
      email: GUEST_EMAIL,
      passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), BCRYPT_ROUNDS),
    },
  });
  startSession(res, user.id);
  res.json(userDoc(user, { withEmail: true }));
});

authRouter.post('/signout', (_req, res) => {
  endSession(res);
  res.status(204).end();
});

/** The signed-in user, with the posts they liked and the saves the like/save buttons read. */
authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: currentUserId(req) },
    include: {
      likes: { orderBy: { createdAt: 'desc' }, include: { post: { include: postInclude } } },
      saves: { orderBy: { createdAt: 'desc' }, select: { id: true, postId: true } },
    },
  });
  if (!user) {
    endSession(res);
    throw new HttpError(401, 'Not authenticated');
  }

  res.json({
    ...userDoc(user, { withEmail: true }),
    liked: user.likes.map((like) => postDoc(like.post)),
    save: user.saves.map((save) => ({ $id: save.id, post: { $id: save.postId } })),
  });
});
