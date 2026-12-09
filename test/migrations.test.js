import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  getMigrationStatus,
  listMigrationFiles,
  MigrationExecutionError,
  MigrationPrerequisiteError,
  runMigrations
} from '../src/migrations.js';

class FakeDatabase {
  constructor({ failOnMigration = false, extensionAvailable = true } = {}) {
    this.applied = new Set();
    this.statements = [];
    this.historyTable = false;
    this.failOnMigration = failOnMigration;
    this.extensionAvailable = extensionAvailable;
  }

  async query(sql, values = []) {
    this.statements.push({ sql, values });
    if (sql.includes('pg_advisory_lock') || sql.includes('pg_advisory_unlock')) {
      return { rows: [] };
    }
    if (sql.includes('to_regclass')) {
      return { rows: [{ present: this.historyTable }] };
    }
    if (sql.includes('pg_extension')) {
      return { rows: [{ available: this.extensionAvailable }] };
    }
    if (sql.includes('CREATE TABLE IF NOT EXISTS public.schema_migrations')) {
      this.historyTable = true;
      return { rows: [] };
    }
    if (sql.includes('SELECT name FROM public.schema_migrations')) {
      return { rows: [...this.applied].map((name) => ({ name })) };
    }
    if (sql.includes('INSERT INTO public.schema_migrations')) {
      this.applied.add(values[0]);
      return { rows: [] };
    }
    if (this.failOnMigration && sql.includes('FAIL_MIGRATION')) {
      const error = new Error('sensitive database failure details');
      error.code = '42601';
      throw error;
    }
    return { rows: [] };
  }

  async connect() {
    return {
      query: (sql, values) => this.query(sql, values),
      release: (discard) => {
        this.discarded = discard;
      }
    };
  }
}

async function withTemporaryMigrations(files, callback) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'sahayi-migrations-'));
  try {
    for (const [name, content] of Object.entries(files)) {
      await fs.writeFile(path.join(directory, name), content);
    }
    return await callback(directory);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
}

test('migration files are listed in deterministic order', async () => {
  await withTemporaryMigrations({
    '002_second.sql': 'SELECT 2;',
    '001_first.sql': 'SELECT 1;',
    'README.txt': 'not a migration'
  }, async (directory) => {
    assert.deepEqual(await listMigrationFiles(directory), [
      '001_first.sql',
      '002_second.sql'
    ]);
  });
});

test('migration status distinguishes applied and pending files', async () => {
  await withTemporaryMigrations({
    '001_first.sql': 'SELECT 1;',
    '002_second.sql': 'SELECT 2;'
  }, async (directory) => {
    const database = new FakeDatabase();
    database.historyTable = true;
    database.applied.add('001_first.sql');

    const status = await getMigrationStatus(database, directory);
    assert.deepEqual(status.migrations.map(({ status: state }) => state), [
      'applied',
      'pending'
    ]);
    assert.deepEqual(status.orphaned, []);
  });
});

test('migrations are recorded once and are not rerun', async () => {
  await withTemporaryMigrations({
    '001_first.sql': 'SELECT 1;',
    '002_second.sql': 'SELECT 2;'
  }, async (directory) => {
    const database = new FakeDatabase();
    assert.deepEqual(await runMigrations(database, directory), [
      '001_first.sql',
      '002_second.sql'
    ]);
    assert.deepEqual(await runMigrations(database, directory), []);
    assert.equal(database.applied.size, 2);
  });
});

test('failed migrations roll back and are not recorded or exposed verbatim', async () => {
  await withTemporaryMigrations({
    '001_broken.sql': 'FAIL_MIGRATION;'
  }, async (directory) => {
    const database = new FakeDatabase({ failOnMigration: true });
    await assert.rejects(
      runMigrations(database, directory),
      (error) => {
        assert.ok(error instanceof MigrationExecutionError);
        assert.match(error.message, /001_broken\.sql/);
        assert.equal(error.message.includes('sensitive database failure details'), false);
        return true;
      }
    );
    assert.equal(database.applied.size, 0);
    assert.ok(database.statements.some(({ sql }) => sql === 'ROLLBACK'));
  });
});

test('required extensions are checked before migrations execute', async () => {
  await withTemporaryMigrations({
    '001_postgis.sql': 'CREATE EXTENSION IF NOT EXISTS postgis;'
  }, async (directory) => {
    const database = new FakeDatabase({ extensionAvailable: false });
    await assert.rejects(
      runMigrations(database, directory),
      (error) => {
        assert.ok(error instanceof MigrationPrerequisiteError);
        assert.match(error.message, /Supabase Dashboard > Database > Extensions/);
        return true;
      }
    );
    assert.equal(database.applied.size, 0);
    assert.equal(database.statements.some(({ sql }) => sql === 'BEGIN'), false);
  });
});

test('migration filenames must have a stable numeric prefix', async () => {
  await withTemporaryMigrations({
    'bad-name.sql': 'SELECT 1;'
  }, async (directory) => {
    await assert.rejects(listMigrationFiles(directory), /Invalid migration filename/);
  });
});
