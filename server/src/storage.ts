import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import { env } from './env';
import { HttpError } from './errors';

/**
 * Image storage on local disk. Everything that knows where files live is in
 * this module, so moving to S3/R2 means replacing it and nothing else.
 */

// The extension comes from this table, never from the uploaded file name.
const EXTENSIONS: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
};

fs.mkdirSync(env.uploadDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: env.uploadDir,
    filename: (_req, file, cb) => cb(null, randomUUID() + EXTENSIONS[file.mimetype]),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (EXTENSIONS[file.mimetype]) cb(null, true);
    else cb(new HttpError(400, 'Only PNG and JPG images are allowed'));
  },
});

/** Parses multipart bodies with an optional single image in the `file` field. */
const singleImage = upload.single('file');

export function imageUrlFor(imageId: string) {
  return `/api/uploads/${imageId}`;
}

export async function removeImage(imageId: string | null | undefined) {
  if (!imageId) return;
  // imageId is a bare file name; basename() keeps it inside the upload dir regardless.
  await fs.promises.rm(path.join(env.uploadDir, path.basename(imageId)), { force: true });
}

/**
 * Multipart handler: the image is on disk before the handler runs, so if the
 * handler rejects the request the file is removed again instead of orphaned.
 */
export function withImage(handler: (req: Request, res: Response) => Promise<void>): RequestHandler[] {
  return [
    singleImage,
    async (req, res) => {
      try {
        await handler(req, res);
      } catch (error) {
        await removeImage(req.file?.filename);
        throw error;
      }
    },
  ];
}
