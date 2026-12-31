import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { prisma } from './db/prisma';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { generalApiLimiter } from './middlewares/rateLimit';
import { AppError } from './utils/errors';
import { authRouter } from './modules/auth/auth.routes';
import { adminBundlesRouter, publicBundlesRouter } from './modules/bundles/bundles.routes';
import { adminLogsRouter, publicLogsRouter } from './modules/logs/logs.routes';
import { offlineRouter } from './modules/offline/offline.routes';
import {
  adminReleasesRouter,
  publicReleasesRouter,
  updaterRouter,
} from './modules/releases/releases.routes';
import { adminSiteRouter, publicSiteRouter } from './modules/site/site.routes';
import {
  adminSoftwaresRouter,
  publicSoftwaresRouter,
} from './modules/softwares/softwares.routes';
import { adminUploadsRouter, publicUploadsRouter } from './modules/uploads/uploads.routes';
import { adminUsersRouter } from './modules/users/users.routes';
import { adminFeedbackRouter, publicFeedbackRouter } from './modules/feedback/feedback.routes';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  if (env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppError(403, 'CORS_FORBIDDEN', `Origin not allowed by CORS: ${origin}`));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));

  const v1 = express.Router();
  v1.use(generalApiLimiter);

  v1.get('/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok', db: 'connected', timestamp: new Date().toISOString() });
    } catch {
      res.status(503).json({
        status: 'degraded',
        db: 'disconnected',
        timestamp: new Date().toISOString(),
      });
    }
  });

  // Public client & auth endpoints
  v1.use('/auth', authRouter);
  v1.use('/softwares', publicSoftwaresRouter);
  v1.use('/bundles', publicBundlesRouter);
  v1.use('/offline-manifest', offlineRouter);
  v1.use('/releases', publicReleasesRouter);
  v1.use('/updater', updaterRouter);
  v1.use('/logs', publicLogsRouter);
  v1.use('/uploads', publicUploadsRouter);
  v1.use('/site', publicSiteRouter);
  v1.use('/feedback', publicFeedbackRouter);

  // Protected admin endpoints
  v1.use('/admin/softwares', adminSoftwaresRouter);
  v1.use('/admin/bundles', adminBundlesRouter);
  v1.use('/admin/releases', adminReleasesRouter);
  v1.use('/admin/logs', adminLogsRouter);
  v1.use('/admin/users', adminUsersRouter);
  v1.use('/admin/uploads', adminUploadsRouter);
  v1.use('/admin/site', adminSiteRouter);
  v1.use('/admin/feedback', adminFeedbackRouter);

  app.use('/api/v1', v1);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
