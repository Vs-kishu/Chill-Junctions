import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import type { Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import { env } from './env.js';
import { HttpError } from './errors.js';

/**
 * Image storage. Everything that knows where files live is in this module.
 *
 * - Cloudinary when CLOUDINARY_URL is set (production): files are served
 *   from Cloudinary's CDN, converted to WebP/AVIF and compressed as browsers allow.
 * - Local disk otherwise (development and tests): files are served by the API
 *   under /api/uploads.
 */

type ImageType = { mime: string; ext: string };

const PNG: ImageType = { mime: 'image/png', ext: '.png' };
const JPEG: ImageType = { mime: 'image/jpeg', ext: '.jpg' };

/** The type is read from the file's first bytes; the client's claimed type and file name are not trusted. */
function detectType(data: Buffer): ImageType | null {
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return PNG;
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return JPEG;
  return null;
}

const FOLDER = 'chilljunction';
const CLOUDINARY_ID = new RegExp(`^${FOLDER}/[0-9a-f-]{36}$`);

// Vercel rejects request bodies over 4.5 MB before they reach the app.
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

if (env.cloudinary) {
  cloudinary.config({ ...env.cloudinary, secure: true });
} else if (process.env.VERCEL) {
  // Vercel's filesystem is read-only and not kept between requests.
  throw new Error('CLOUDINARY_URL must be set on Vercel');
} else {
  fs.mkdirSync(env.uploadDir, { recursive: true });
}

export const storageKind = env.cloudinary ? 'cloudinary' : 'disk';

/** Stores the image and returns its id. */
async function putImage(data: Buffer, type: ImageType): Promise<string> {
  const name = randomUUID();
  if (env.cloudinary) {
    const result = await new Promise<{ public_id: string }>((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          { folder: FOLDER, public_id: name, resource_type: 'image', overwrite: false },
          (error, uploaded) => (error || !uploaded ? reject(error) : resolve(uploaded))
        )
        .end(data);
    });
    return result.public_id; // "chilljunction/<uuid>"
  }
  const key = name + type.ext;
  await fs.promises.writeFile(path.join(env.uploadDir, key), data);
  return key;
}

export function imageUrlFor(imageId: string) {
  if (CLOUDINARY_ID.test(imageId)) {
    // f_auto/q_auto: Cloudinary picks the smallest format and quality each browser accepts.
    return cloudinary.url(imageId, { secure: true, fetch_format: 'auto', quality: 'auto' });
  }
  return `/api/uploads/${imageId}`;
}

export async function removeImage(imageId: string | null | undefined) {
  if (!imageId) return;
  if (CLOUDINARY_ID.test(imageId)) {
    if (env.cloudinary) await cloudinary.uploader.destroy(imageId, { invalidate: true });
    return;
  }
  // A disk file name; basename() keeps it from pointing anywhere else.
  await fs.promises.rm(path.join(env.uploadDir, path.basename(imageId)), { force: true });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === PNG.mime || file.mimetype === JPEG.mime) cb(null, true);
    else cb(new HttpError(400, 'Only PNG and JPG images are allowed'));
  },
});

/** Checks the uploaded image and stores it; req.file.filename is then its id. */
const storeImage: RequestHandler = async (req, _res, next) => {
  if (!req.file) return next();
  const type = detectType(req.file.buffer);
  if (!type) throw new HttpError(400, 'Only PNG and JPG images are allowed');

  req.file.filename = await putImage(req.file.buffer, type);
  next();
};

/**
 * Multipart handler with an optional single image in the `file` field. The
 * image is stored before the handler runs, so if the handler rejects the
 * request the image is removed again instead of orphaned.
 */
export function withImage(handler: (req: Request, res: Response) => Promise<void>): RequestHandler[] {
  return [
    upload.single('file'),
    storeImage,
    async (req, res) => {
      try {
        await handler(req, res);
      } catch (error) {
        await removeImage(req.file?.filename).catch((cleanupError) => console.error(cleanupError));
        throw error;
      }
    },
  ];
}
