import { createApp } from './app.js';
import { getConfig } from './config.js';
import { pool } from './db.js';

const config = getConfig();
const app = createApp();

const server = app.listen(config.port, () => {
  console.log(`${config.appName} listening on port ${config.port}`);
});

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down`);
  server.close(async () => {
    try {
      await pool.end();
      process.exitCode = 0;
    } catch (error) {
      const code = typeof error.code === 'string' ? error.code : 'unknown';
      console.error(`PostgreSQL pool shutdown failed (code: ${code})`);
      process.exitCode = 1;
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
