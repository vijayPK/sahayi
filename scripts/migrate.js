import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../src/db.js';
import {
  getMigrationStatus,
  MigrationExecutionError,
  MigrationPrerequisiteError,
  runMigrations
} from '../src/migrations.js';

const directory = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

async function main() {
  if (process.argv.includes('--status')) {
    const { migrations, orphaned } = await getMigrationStatus(pool, directory);
    for (const migration of migrations) {
      console.log(`${migration.status.padEnd(7)} ${migration.name}`);
    }
    for (const name of orphaned) {
      console.warn(`Applied migration missing from source: ${name}`);
    }
    return;
  }

  const applied = await runMigrations(pool, directory);
  if (applied.length === 0) {
    console.log('Database schema is up to date');
    return;
  }
  for (const file of applied) console.log(`Applied ${file}`);
}

try {
  await main();
} catch (error) {
  const code = typeof error.code === 'string' ? ` (database error code: ${error.code})` : '';
  if (error instanceof MigrationExecutionError || error instanceof MigrationPrerequisiteError) {
    console.error(error.message);
  } else {
    console.error(`Migration operation failed${code}`);
  }
  process.exitCode = 1;
} finally {
  try {
    await pool.end();
  } catch (error) {
    const code = typeof error.code === 'string' ? ` (database error code: ${error.code})` : '';
    console.error(`PostgreSQL pool shutdown failed${code}`);
    process.exitCode = 1;
  }
}
