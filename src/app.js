import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { getAuthConfig, getConfig } from './config.js';
import { pool, probeDatabase } from './db.js';
import { apiRouter } from './routes/api.js';
import { errorHandler } from './middleware/error-handler.js';
import { createAuthRepository } from './auth/repository.js';
import { createAuthService } from './auth/service.js';
import { createBrevoEmailSender } from './auth/email.js';
import { createAuthRouter } from './auth/routes.js';
import { createJobsRepository } from './jobs/repository.js';
import { createJobsService } from './jobs/service.js';
import { createJobsRouter } from './jobs/routes.js';
import { getJobsConfig } from './jobs/config.js';
import { getNotificationConfig } from './notifications/config.js';
import { createNotificationsRepository } from './notifications/repository.js';
import { createNotificationsService } from './notifications/service.js';
import { createNotificationsRouter } from './notifications/routes.js';

export function createApp({
  database = pool,
  databaseProbe = probeDatabase,
  authRepository,
  authService,
  authConfig,
  emailSender,
  jobsRepository,
  jobsService,
  jobsConfig,
  notificationsRepository,
  notificationsService,
  notificationsConfig
} = {}) {
  const config = getConfig();
  const resolvedAuthConfig = authConfig || getAuthConfig();
  const resolvedAuthRepository = authRepository || createAuthRepository(database);
  const resolvedJobsRepository = jobsRepository || createJobsRepository(database);
  const resolvedJobsConfig = jobsConfig || getJobsConfig();
  const resolvedNotificationsConfig = notificationsConfig || getNotificationConfig();
  const resolvedAuthService = authService || createAuthService({
    repository: resolvedAuthRepository,
    config: resolvedAuthConfig,
    emailSender: emailSender || createBrevoEmailSender(resolvedAuthConfig)
  });
  const resolvedJobsService = jobsService || createJobsService({
    repository: resolvedJobsRepository,
    config: resolvedJobsConfig
  });
  const resolvedNotificationsRepository = notificationsRepository
    || createNotificationsRepository(database);
  const resolvedNotificationsService = notificationsService || createNotificationsService({
    repository: resolvedNotificationsRepository,
    config: resolvedNotificationsConfig
  });
  const app = express();

  app.disable('x-powered-by');
  if (config.trustProxyHops > 0) app.set('trust proxy', config.trustProxyHops);
  app.use(pinoHttp({
    level: config.logLevel,
    redact: {
      paths: ['req.headers.authorization', 'req.headers.cookie', 'req.headers.x-api-key'],
      censor: '[REDACTED]'
    }
  }));
  app.use(helmet());
  app.use(cors({
    origin(origin, callback) {
      if (!origin || config.corsOrigins.length === 0) {
        callback(null, true);
        return;
      }
      callback(null, config.corsOrigins.includes(origin));
    },
    credentials: true
  }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', async (req, res) => {
    try {
      const { postgisAvailable } = await databaseProbe(database);
      if (!postgisAvailable) {
        return res.status(503).json({ status: 'unhealthy' });
      }
      return res.status(200).json({
        status: 'ok',
        service: config.appName,
        database: 'ok',
        postgis: 'ok'
      });
    } catch (error) {
      req.log.error({ code: error.code }, 'Database health check failed');
      return res.status(503).json({ status: 'unhealthy' });
    }
  });

  app.get('/ready', async (req, res) => {
    try {
      await database.query('SELECT 1');
      const notificationReady = resolvedNotificationsConfig.issues.length === 0;
      const ready = config.nodeEnv !== 'production' || notificationReady;
      return res.status(ready ? 200 : 503).json({
        status: ready ? 'ready' : 'not_ready',
        checks: {
          database: 'ok',
          notifications: notificationReady
            ? resolvedNotificationsConfig.enabled ? 'configured' : 'disabled'
            : 'not_configured'
        }
      });
    } catch (error) {
      req.log.error({ code: error.code }, 'Application readiness check failed');
      return res.status(503).json({
        status: 'not_ready',
        checks: { database: 'unavailable', notifications: 'unknown' }
      });
    }
  });

  app.use('/api/v1', apiRouter);
  app.use('/api/v1', createAuthRouter({
    service: resolvedAuthService,
    repository: resolvedAuthRepository,
    database,
    config: resolvedAuthConfig
  }));
  app.use('/api/v1', createJobsRouter({
    service: resolvedJobsService,
    repository: resolvedAuthRepository,
    config: resolvedAuthConfig
  }));
  app.use('/api/v1', createNotificationsRouter({
    service: resolvedNotificationsService,
    repository: resolvedAuthRepository,
    config: resolvedAuthConfig
  }));
  app.use(errorHandler);

  return app;
}
