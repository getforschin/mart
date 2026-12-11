import 'reflect-metadata';
import dotenv from 'dotenv';
import express, { Application, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import path from 'path';
import fs from 'fs';
import { initializeDatabase } from './core/database/data-source';
import { connectRedis, disconnectRedis } from './core/redis/redis-client';
import { globalErrorHandler, notFoundHandler } from './core/interceptors/error-handler.middleware';
import { tenantContextMiddleware } from './core/interceptors/tenant-context.middleware';
import { rateLimitMiddleware } from './core/interceptors/rate-limit.middleware';
import { logInfo, logError } from './core/logging/logger';

dotenv.config();

const PORT = parseInt(process.env.PORT ?? '3000', 10);

async function bootstrap(): Promise<void> {
  logInfo('Server', 'Initializing Mart Omnichannel Retail API');

  await initializeDatabase();
  logInfo('Server', 'Database connection established');

  const redisConnected = await connectRedis();
  logInfo('Server', `Redis connection ${redisConnected ? 'established' : 'unavailable (degraded mode)'}`);

  const app: Application = express();

  app.get('/', (_req: Request, res: Response) => {
    res.redirect('/api/docs');
  });

  app.use(helmet());
  const corsOrigins = (process.env.CORS_ORIGINS ?? '*')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.use(
    cors({
      origin: corsOrigins.includes('*') ? true : corsOrigins,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(rateLimitMiddleware);

  // POS release artifacts (electron-updater latest.yml + Setup/portable/PDF/README)
  const { posReleaseService } = await import('./core/services/pos-release.service');
  const releasesDir = posReleaseService.ensureReleasesDir();
  app.use(
    '/pos-releases',
    express.static(releasesDir, {
      fallthrough: true,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=60');
      },
    }),
  );
  logInfo('Server', `POS releases static host at /pos-releases → ${releasesDir}`);

  // Binary upload for release publish (Setup.exe, portable, yml, pdf, readme).
  // Streams to disk; large files should send X-Chunk-Index / X-Chunk-Total (4–8 MB chunks)
  // so Railway proxy does not 502 on a single 80MB+ body.
  app.put(
    '/api/v1/admin/releases/files/:filename',
    (req: Request, res: Response, next: NextFunction) => {
      void (async () => {
        try {
          const secretHeader =
            (typeof req.headers['x-release-secret'] === 'string'
              ? req.headers['x-release-secret']
              : undefined) ??
            (typeof req.headers['x-import-secret'] === 'string'
              ? req.headers['x-import-secret']
              : undefined);
          posReleaseService.assertPublishSecret(secretHeader);
          const filename = String(req.params.filename ?? '');
          const chunkIndexRaw = req.headers['x-chunk-index'];
          const chunkTotalRaw = req.headers['x-chunk-total'];
          const hasChunks =
            typeof chunkIndexRaw === 'string' &&
            chunkIndexRaw.length > 0 &&
            typeof chunkTotalRaw === 'string' &&
            chunkTotalRaw.length > 0;

          if (hasChunks) {
            const chunkIndex = Number(chunkIndexRaw);
            const chunkTotal = Number(chunkTotalRaw);
            const result = await posReleaseService.saveUploadedChunk(
              filename,
              req,
              chunkIndex,
              chunkTotal,
            );
            res.status(200).json({
              ok: true,
              filename: result.filename,
              bytes: result.bytes,
              complete: result.complete,
              chunkIndex,
              chunkTotal,
            });
            return;
          }

          const result = await posReleaseService.saveUploadedStream(filename, req);
          if (result.bytes === 0) {
            res.status(400).json({ message: 'Empty upload body' });
            return;
          }
          res.status(200).json({ ok: true, filename: result.filename, bytes: result.bytes, complete: true });
        } catch (error) {
          next(error);
        }
      })();
    },
  );

  app.delete(
    '/api/v1/admin/releases/files/:filename',
    (req: Request, res: Response, next: NextFunction) => {
      void (async () => {
        try {
          const secretHeader =
            (typeof req.headers['x-release-secret'] === 'string'
              ? req.headers['x-release-secret']
              : undefined) ??
            (typeof req.headers['x-import-secret'] === 'string'
              ? req.headers['x-import-secret']
              : undefined);
          posReleaseService.assertPublishSecret(secretHeader);
          const filename = String(req.params.filename ?? '');
          const result = posReleaseService.deleteFile(filename);
          res.status(200).json({ ok: true, deleted: result.deleted, bytes: result.bytes });
        } catch (error) {
          next(error);
        }
      })();
    },
  );

  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    res.on('finish', () => {
      logInfo('HTTP', `${req.method} ${req.path}`, {
        statusCode: res.statusCode,
        durationMs: Date.now() - start,
      });
    });
    next();
  });

  const swaggerPath = path.join(__dirname, 'swagger', 'swagger.json');
  if (fs.existsSync(swaggerPath)) {
    const swaggerDocument = JSON.parse(fs.readFileSync(swaggerPath, 'utf-8')) as Record<string, unknown>;
    app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
    logInfo('Server', 'Swagger UI available at /api/docs');
  }

  app.use('/api/v1/sync', tenantContextMiddleware);
  app.use('/api/v1/barcode', tenantContextMiddleware);
  app.use('/api/v1/analytics', tenantContextMiddleware);
  app.use('/api/v1/dashboard', tenantContextMiddleware);
  app.use('/api/v1/catalog', tenantContextMiddleware);
  app.use('/api/v1/parties', tenantContextMiddleware);
  app.use('/api/v1/purchases', tenantContextMiddleware);
  app.use('/api/v1/stock', tenantContextMiddleware);
  app.use('/api/v1/schemes', tenantContextMiddleware);
  app.use('/api/v1/sales', tenantContextMiddleware);
  app.use('/api/v1/accounts', tenantContextMiddleware);
  app.use('/api/v1/expenses', tenantContextMiddleware);
  app.use('/api/v1/sms', tenantContextMiddleware);
  app.use('/api/v1/ecommerce', tenantContextMiddleware);
  app.use('/api/v1/reports', tenantContextMiddleware);
  app.use('/api/v1/receipt-print', tenantContextMiddleware);

  // Meta WhatsApp webhook (no tenant auth — verified via hub.challenge)
  const { whatsappService } = await import('./core/services/whatsapp.service');
  app.get('/api/v1/whatsapp/webhook', (req: Request, res: Response) => {
    void (async () => {
      const mode = String(req.query['hub.mode'] ?? '');
      const token = String(req.query['hub.verify_token'] ?? '');
      const challenge = String(req.query['hub.challenge'] ?? '');
      const verified = await whatsappService.handleWebhookVerify(mode, token, challenge);
      if (verified !== null) {
        res.status(200).send(verified);
        return;
      }
      res.status(403).send('Forbidden');
    })();
  });
  app.post('/api/v1/whatsapp/webhook', (req: Request, res: Response) => {
    res.status(200).send('EVENT_RECEIVED');
    void whatsappService.handleWebhookPayload(req.body);
  });

  // Tenant middleware for WhatsApp admin APIs only (skip Meta webhook)
  app.use('/api/v1/whatsapp', (req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/webhook' || req.originalUrl.includes('/whatsapp/webhook')) {
      next();
      return;
    }
    void tenantContextMiddleware(req, res, next);
  });

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { RegisterRoutes } = require('./routes/routes') as {
      RegisterRoutes: (app: Application) => void;
    };
    RegisterRoutes(app);
    logInfo('Server', 'TSOA routes registered');
  } catch (error) {
    logError('Server', error);
    logInfo('Server', 'TSOA routes not yet generated — run npm run build to generate routes');
  }

  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  whatsappService.startOutboxWorker();

  const server = app.listen(PORT, () => {
    logInfo('Server', `Mart Omnichannel Retail API listening on port ${PORT}`);
  });

  const shutdown = async (signal: string): Promise<void> => {
    logInfo('Server', `Received ${signal}, shutting down gracefully`);
    whatsappService.stopOutboxWorker();
    server.close(async () => {
      await disconnectRedis();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

bootstrap().catch((error: unknown) => {
  logError('Server.bootstrap', error);
  process.exit(1);
});
