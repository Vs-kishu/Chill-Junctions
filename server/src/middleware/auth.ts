import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../env.js';
import { HttpError } from '../errors.js';

const COOKIE = 'cj_session';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

declare module 'express-serve-static-core' {
  interface Request {
    userId?: string;
  }
}

function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    // SameSite=None is only accepted by browsers together with Secure.
    secure: env.isProd || env.cookieSameSite === 'none',
    sameSite: env.cookieSameSite,
    path: '/',
  };
}

export function startSession(res: Response, userId: string) {
  const token = jwt.sign({}, env.jwtSecret, {
    subject: userId,
    expiresIn: MAX_AGE_SECONDS,
    algorithm: 'HS256',
  });
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: MAX_AGE_SECONDS * 1000 });
}

export function endSession(res: Response) {
  res.clearCookie(COOKIE, cookieOptions());
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const token = req.cookies?.[COOKIE];
  try {
    const payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
    if (typeof payload === 'string' || !payload.sub) throw new Error('no subject');
    req.userId = payload.sub;
    next();
  } catch {
    next(new HttpError(401, 'Not authenticated'));
  }
};

/** The signed-in user's id. Only call behind requireAuth. */
export function currentUserId(req: Request): string {
  if (!req.userId) throw new HttpError(401, 'Not authenticated');
  return req.userId;
}
