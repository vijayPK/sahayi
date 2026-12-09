import test from 'node:test';
import assert from 'node:assert/strict';
import { getDatabaseConfig } from '../src/config.js';
import { createDatabasePool, probeDatabase } from '../src/db.js';

function fakeDatabaseUrl() {
  return ['postgresql:', '', 'db.invalid', 'platform'].join('/');
}

test('database URL takes precedence and pool settings are configurable', () => {
  const config = getDatabaseConfig({
    DATABASE_URL: fakeDatabaseUrl(),
    DB_HOST: 'ignored.invalid',
    DB_SSL: 'true',
    DB_POOL_MAX: '4',
    DB_CONNECTION_TIMEOUT: '2500'
  });

  assert.equal(config.connectionString, fakeDatabaseUrl());
  assert.equal(config.host, undefined);
  assert.equal(config.max, 4);
  assert.equal(config.connectionTimeoutMillis, 2500);
  assert.deepEqual(config.ssl, { rejectUnauthorized: true });
});

test('individual database fields are supported when no URL is configured', () => {
  const config = getDatabaseConfig({
    DB_HOST: 'localhost',
    DB_PORT: '5433',
    DB_NAME: 'sahayi_test',
    DB_USER: 'test_user',
    DB_PASSWORD: 'test_password',
    DB_SSL: 'false'
  });

  assert.equal(config.host, 'localhost');
  assert.equal(config.port, 5433);
  assert.equal(config.database, 'sahayi_test');
  assert.equal(config.user, 'test_user');
  assert.equal(config.password, 'test_password');
  assert.equal(config.ssl, false);
});

test('partial individual database configuration fails clearly', () => {
  assert.throws(
    () => getDatabaseConfig({ DB_HOST: 'localhost' }),
    /Missing database configuration/
  );
});

test('invalid pool values fail validation', () => {
  assert.throws(
    () => getDatabaseConfig({ DB_POOL_MAX: '0' }),
    /DB_POOL_MAX must be a positive integer/
  );
});

test('production database configuration requires verified TLS', () => {
  assert.throws(
    () => getDatabaseConfig({
      NODE_ENV: 'production',
      DATABASE_URL: fakeDatabaseUrl(),
      DB_SSL: 'false'
    }),
    /DB_SSL must be true in production/
  );
  assert.throws(
    () => getDatabaseConfig({
      NODE_ENV: 'production',
      DATABASE_URL: `${fakeDatabaseUrl()}?sslmode=disable`
    }),
    /must not disable TLS or certificate verification/
  );
});

test('database pool receives only configured options', () => {
  let receivedOptions;
  class FakePool {
    constructor(options) {
      receivedOptions = options;
    }

    on() {}
  }

  createDatabasePool({
    DATABASE_URL: fakeDatabaseUrl(),
    DB_SSL: 'false'
  }, FakePool);

  assert.deepEqual(receivedOptions, {
    connectionString: fakeDatabaseUrl(),
    ssl: false,
    max: 10,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000
  });
});

test('database probe checks connectivity and PostGIS', async () => {
  const statements = [];
  const database = {
    async query(sql) {
      statements.push(sql);
      return { rows: [{ available: true }] };
    }
  };

  assert.deepEqual(await probeDatabase(database), { postgisAvailable: true });
  assert.equal(statements.length, 2);
  assert.match(statements[1], /pg_extension/);
});

test('database probe surfaces a connection failure to its caller', async () => {
  const database = {
    async query() {
      const error = new Error('connection failed');
      error.code = 'ECONNREFUSED';
      throw error;
    }
  };

  await assert.rejects(probeDatabase(database), /connection failed/);
});
