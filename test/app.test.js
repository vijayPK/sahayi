import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:5173';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-'.padEnd(48, 'a');
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-'.padEnd(48, 'b');
process.env.RATE_LIMIT_SECRET = 'test-rate-limit-secret-'.padEnd(48, 'c');

test('health endpoint is available', async () => {
  const response = await request(createApp({
    databaseProbe: async () => ({ postgisAvailable: true })
  })).get('/health');
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'ok');
});

test('health endpoint reports unavailable database without exposing errors', async () => {
  const response = await request(createApp({
    databaseProbe: async () => {
      throw new Error('connection string must not appear in response');
    }
  })).get('/health');
  assert.equal(response.status, 503);
  assert.deepEqual(response.body, { status: 'unhealthy' });
  assert.equal(JSON.stringify(response.body).includes('connection string'), false);
});

test('health endpoint reports missing PostGIS without database details', async () => {
  const response = await request(createApp({
    databaseProbe: async () => ({ postgisAvailable: false })
  })).get('/health');
  assert.equal(response.status, 503);
  assert.deepEqual(response.body, { status: 'unhealthy' });
});

test('API v1 root is available', async () => {
  const response = await request(createApp()).get('/api/v1');
  assert.equal(response.status, 200);
  assert.equal(response.body.version, 'v1');
});

test('user profile endpoint requires an access token', async () => {
  const response = await request(createApp()).get('/api/v1/users/me');
  assert.equal(response.status, 401);
  assert.equal(response.body.code, 'unauthorized');
});
