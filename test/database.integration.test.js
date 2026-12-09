import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

const { Pool } = pg;
const enabled = process.env.RUN_DB_INTEGRATION_TESTS === 'true'
  && Boolean(process.env.TEST_DATABASE_URL);

if (!enabled) {
  console.warn(
    'Database integration tests not run: set RUN_DB_INTEGRATION_TESTS=true and TEST_DATABASE_URL to a disposable local PostGIS database.'
  );
}

let connectionString;
if (enabled) {
  const parsed = new URL(process.env.TEST_DATABASE_URL);
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname)) {
    throw new Error('Integration tests only allow a loopback test database host');
  }
  if (process.env.TEST_DATABASE_URL === process.env.DATABASE_URL) {
    throw new Error('Integration test database must differ from DATABASE_URL');
  }
  connectionString = process.env.TEST_DATABASE_URL;
}

test('disposable PostgreSQL has PostGIS and executes spatial-distance queries', {
  skip: !enabled && 'Opt in with a disposable loopback TEST_DATABASE_URL'
}, async () => {
  const pool = new Pool({
    connectionString,
    ssl: false,
    max: 1,
    connectionTimeoutMillis: 3000
  });

  try {
    const { rows } = await pool.query(`
      SELECT
        EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') AS postgis,
        ST_DWithin(
          ST_SetSRID(ST_MakePoint(0, 0), 4326)::geography,
          ST_SetSRID(ST_MakePoint(0.01, 0), 4326)::geography,
          5000
        ) AS within_five_km
    `);
    assert.equal(rows[0].postgis, true);
    assert.equal(rows[0].within_five_km, true);
  } finally {
    await pool.end();
  }
});
