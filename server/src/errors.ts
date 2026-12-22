import { Prisma } from '@prisma/client';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids arrive from the URL; anything that is not a uuid cannot exist. */
export function idParam(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new HttpError(404, 'Not found');
  }
  return value;
}

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new HttpError(404, 'Not found'));
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ message: err.message });
    return;
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const field = first?.path.join('.');
    res.status(400).json({
      message: field ? `${field}: ${first.message}` : first?.message ?? 'Invalid request',
    });
    return;
  }
  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE' ? 'Image is too large (max 5 MB)' : 'Invalid upload';
    res.status(400).json({ message });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({ message: 'Already exists' });
      return;
    }
    if (err.code === 'P2025' || err.code === 'P2003') {
      res.status(404).json({ message: 'Not found' });
      return;
    }
  }
  if ((err as { type?: string })?.type === 'entity.parse.failed') {
    res.status(400).json({ message: 'Invalid JSON' });
    return;
  }
  console.error(err);
  res.status(500).json({ message: 'Internal server error' });
};
