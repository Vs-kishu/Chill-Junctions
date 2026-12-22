import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './env';
import { errorHandler, notFound } from './errors';
import { requireAuth } from './middleware/auth';
import { authRouter } from './routes/auth';
import { avatarsRouter } from './routes/avatars';
import { postsRouter } from './routes/posts';
import { usersRouter } from './routes/users';

export function createApp() {
  const app = express();
  if (env.isProd) app.set('trust proxy', 1);

  // Images are loaded by the frontend from another origin in production.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: env.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  api.use(
    '/uploads',
    express.static(env.uploadDir, { index: false, maxAge: '30d', immutable: true })
  );
  api.use('/avatars', avatarsRouter);
  api.use('/auth', authRouter);
  api.use('/posts', requireAuth, postsRouter);
  api.use('/users', requireAuth, usersRouter);

  app.use('/api', api);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
