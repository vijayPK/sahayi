import pg from 'pg';
import { getDatabaseConfig } from './config.js';

const { Pool } = pg;

export function createDatabasePool(env = process.env, PoolClass = Pool) {
  const config = getDatabaseConfig(env);
  const options = Object.fromEntries(
    Object.entries(config).filter(([, value]) => value !== undefined)
  );
  const databasePool = new PoolClass(options);
  databasePool.on('error', (error) => {
    const code = typeof error.code === 'string' ? error.code : 'unknown';
    console.error(`Idle PostgreSQL connection error (code: ${code})`);
  });
  return databasePool;
}

export const pool = createDatabasePool();

export async function withTransaction(callback, database = pool) {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function probeDatabase(database = pool) {
  await database.query('SELECT 1');
  const { rows } = await database.query(
    "SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') AS available"
  );
  return { postgisAvailable: rows[0]?.available === true };
}
