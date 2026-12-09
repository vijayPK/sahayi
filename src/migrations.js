import fs from 'node:fs/promises';
import path from 'node:path';

const migrationNamePattern = /^\d{3,}_[a-z0-9_-]+\.sql$/;
const migrationLockName = 'sahayi:migrations';

export class MigrationExecutionError extends Error {
  constructor(file, code) {
    super(`Migration ${file} failed${code ? ` (database error code: ${code})` : ''}`);
    this.name = 'MigrationExecutionError';
    this.file = file;
    this.code = code;
  }
}

export class MigrationPrerequisiteError extends Error {
  constructor(extension) {
    super(
      `Required PostgreSQL extension "${extension}" is not enabled. ` +
      'Enable it from Supabase Dashboard > Database > Extensions before migrating.'
    );
    this.name = 'MigrationPrerequisiteError';
  }
}

export async function listMigrationFiles(directory) {
  const files = (await fs.readdir(directory))
    .filter((file) => file.endsWith('.sql'))
    .sort((left, right) => left.localeCompare(right, 'en'));

  const seenPrefixes = new Set();
  for (const file of files) {
    if (!migrationNamePattern.test(file)) {
      throw new Error(`Invalid migration filename: ${file}`);
    }
    const prefix = file.split('_', 1)[0];
    if (seenPrefixes.has(prefix)) {
      throw new Error(`Duplicate migration sequence: ${prefix}`);
    }
    seenPrefixes.add(prefix);
  }

  return files;
}

async function migrationHistoryExists(database) {
  const { rows } = await database.query(
    "SELECT to_regclass('public.schema_migrations') IS NOT NULL AS present"
  );
  return rows[0]?.present === true;
}

async function getAppliedNames(database) {
  if (!(await migrationHistoryExists(database))) return [];
  const { rows } = await database.query(
    'SELECT name FROM public.schema_migrations ORDER BY name'
  );
  return rows.map(({ name }) => name);
}

export async function getMigrationStatus(database, directory) {
  const files = await listMigrationFiles(directory);
  const appliedNames = await getAppliedNames(database);
  const appliedSet = new Set(appliedNames);
  const availableSet = new Set(files);

  return {
    migrations: files.map((name) => ({
      name,
      status: appliedSet.has(name) ? 'applied' : 'pending'
    })),
    orphaned: appliedNames.filter((name) => !availableSet.has(name))
  };
}

async function assertRequiredExtensionsEnabled(database, files, directory) {
  const extensions = new Set();
  const extensionPattern = /CREATE\s+EXTENSION(?:\s+IF\s+NOT\s+EXISTS)?\s+["']?([a-z0-9_]+)["']?/gi;

  for (const file of files) {
    const sql = await fs.readFile(path.join(directory, file), 'utf8');
    for (const match of sql.matchAll(extensionPattern)) {
      extensions.add(match[1].toLowerCase());
    }
  }

  for (const extension of extensions) {
    const { rows } = await database.query(
      'SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = $1) AS available',
      [extension]
    );
    if (rows[0]?.available !== true) {
      throw new MigrationPrerequisiteError(extension);
    }
  }
}

export async function runMigrations(pool, directory) {
  const files = await listMigrationFiles(directory);
  const client = await pool.connect();
  let lockAcquired = false;
  let discardClient = false;

  try {
    await client.query('SELECT pg_advisory_lock(hashtext($1))', [migrationLockName]);
    lockAcquired = true;

    const appliedNames = new Set(await getAppliedNames(client));
    const pending = files.filter((file) => !appliedNames.has(file));
    await assertRequiredExtensionsEnabled(client, pending, directory);
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query('ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY');
    await client.query('REVOKE ALL ON TABLE public.schema_migrations FROM PUBLIC');

    const applied = [];
    for (const file of pending) {
      const sql = await fs.readFile(path.join(directory, file), 'utf8');
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query(
          'INSERT INTO public.schema_migrations (name) VALUES ($1)',
          [file]
        );
        await client.query('COMMIT');
        applied.push(file);
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch {
          discardClient = true;
        }
        throw new MigrationExecutionError(
          file,
          typeof error.code === 'string' ? error.code : undefined
        );
      }
    }
    return applied;
  } finally {
    if (lockAcquired) {
      try {
        await client.query('SELECT pg_advisory_unlock(hashtext($1))', [migrationLockName]);
      } catch {
        discardClient = true;
      }
    }
    client.release(discardClient);
  }
}
