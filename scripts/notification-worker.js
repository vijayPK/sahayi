import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { getNotificationConfig } from '../src/notifications/config.js';
import { createFcmClient } from '../src/notifications/fcm.js';
import { createNotificationWorker } from '../src/notifications/worker.js';

let stopping = false;
let healthServer;
let pool;
const stop = () => { stopping = true; };

process.once('SIGINT', stop);
process.once('SIGTERM', stop);

try {
  const workerDatabaseUrl = process.env.NOTIFICATION_WORKER_DATABASE_URL;
  if (process.env.NODE_ENV === 'production' && !workerDatabaseUrl) {
    throw new Error('NOTIFICATION_WORKER_DATABASE_URL is required in production');
  }
  if (workerDatabaseUrl) process.env.DATABASE_URL = workerDatabaseUrl;
  ({ pool } = await import('../src/db.js'));
  const { createNotificationsRepository } = await import('../src/notifications/repository.js');
  const config = getNotificationConfig();
  if (!config.enabled || !config.firebaseConfigured || !config.deviceTokenEncryptionKey) {
    throw new Error('Notification worker configuration is incomplete');
  }
  await pool.query('SELECT 1');
  const workerId = randomUUID();
  const worker = createNotificationWorker({
    repository: createNotificationsRepository(pool),
    fcm: createFcmClient({ config }),
    config,
    workerId,
    logger: {
      info(event) {
        console.log(JSON.stringify({ level: 'info', ...event }));
      },
      error(event) {
        console.error(JSON.stringify({ level: 'error', ...event }));
      }
    }
  });
  healthServer = createServer((req, res) => {
    if (req.url !== '/health') {
      res.writeHead(404);
      res.end();
      return;
    }
    const health = worker.health();
    res.writeHead(health.status === 'ready' ? 200 : 503, {
      'content-type': 'application/json'
    });
    res.end(JSON.stringify(health));
  });
  await new Promise((resolve, reject) => {
    healthServer.once('error', reject);
    healthServer.listen(config.healthPort, '0.0.0.0', resolve);
  });
  console.log(JSON.stringify({
    event: 'notification_worker_ready',
    workerId,
    batchSize: config.batchSize
  }));
  await worker.run({ shouldStop: () => stopping });
} catch (error) {
  console.error(JSON.stringify({
    event: 'notification_worker_start_failed',
    code: typeof error.code === 'string' ? error.code : 'configuration_or_database_error'
  }));
  process.exitCode = 1;
} finally {
  process.removeListener('SIGINT', stop);
  process.removeListener('SIGTERM', stop);
  if (healthServer?.listening) {
    await new Promise((resolve) => healthServer.close(resolve));
  }
  try {
    await pool?.end();
  } catch (error) {
    console.error(JSON.stringify({
      event: 'notification_worker_shutdown_failed',
      code: typeof error.code === 'string' ? error.code : 'unknown'
    }));
    process.exitCode = 1;
  }
}
