import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { getNotificationConfig } from '../src/notifications/config.js';
import { createDeviceTokenCrypto } from '../src/notifications/device-token-crypto.js';
import { createFcmClient } from '../src/notifications/fcm.js';
import { createNotificationsRouter } from '../src/notifications/routes.js';
import { createNotificationsService } from '../src/notifications/service.js';
import {
  buildPushMessage,
  classifyFcmError,
  createNotificationWorker
} from '../src/notifications/worker.js';
import { AuthError } from '../src/auth/errors.js';

const encryptionKey = Buffer.alloc(32, 7).toString('base64');
const deviceToken = `fcm-test-token-${'x'.repeat(40)}`;
const workerConfig = {
  enabled: true,
  firebaseConfigured: true,
  deviceTokenEncryptionKey: encryptionKey,
  maxRetries: 3,
  batchSize: 10,
  processingLockSeconds: 300,
  retryBaseDelayMs: 5000,
  pollIntervalMs: 1000
};

test('notification configuration is optional locally and reports production readiness issues', () => {
  const local = getNotificationConfig({ NODE_ENV: 'development' });
  assert.equal(local.enabled, false);
  assert.deepEqual(local.issues, []);

  const production = getNotificationConfig({ NODE_ENV: 'production' });
  assert.ok(production.issues.includes('FCM_ENABLED'));
  assert.ok(production.issues.includes('DEVICE_TOKEN_ENCRYPTION_KEY'));

  const multiline = getNotificationConfig({
    NODE_ENV: 'development',
    FCM_ENABLED: 'true',
    FIREBASE_PROJECT_ID: 'test-project',
    FIREBASE_CLIENT_EMAIL: 'firebase@example.invalid',
    FIREBASE_PRIVATE_KEY: 'line-one\\nline-two'
  });
  assert.equal(multiline.privateKey, 'line-one\nline-two');
  assert.equal(multiline.firebaseConfigured, true);
});

test('device-token encryption authenticates ciphertext and provides stable keyed fingerprints', () => {
  const tokenCrypto = createDeviceTokenCrypto(encryptionKey);
  const encrypted = tokenCrypto.encrypt(deviceToken);
  assert.notEqual(encrypted, deviceToken);
  assert.match(encrypted, /^v1\./);
  assert.equal(tokenCrypto.decrypt(encrypted), deviceToken);
  assert.equal(tokenCrypto.hash(deviceToken), tokenCrypto.hash(deviceToken));
  assert.notEqual(tokenCrypto.hash(deviceToken), deviceToken);
  const tampered = encrypted.split('.');
  tampered[3] = `${tampered[3][0] === 'A' ? 'B' : 'A'}${tampered[3].slice(1)}`;
  assert.throws(() => tokenCrypto.decrypt(tampered.join('.')));
});

test('device registration encrypts tokens, accepts multiple platforms, and never returns token data', async () => {
  const statements = [];
  const client = {
    async query(sql, values) {
      statements.push({ sql, values });
      if (sql.includes('INSERT INTO device_tokens')) {
        return {
          rows: [{
            id: '00000000-0000-4000-8000-000000000001',
            platform: 'android',
            token_hint: deviceToken.slice(-6),
            device_identifier: 'phone-1',
            app_version: '1.0',
            description: null,
            active: true,
            last_seen_at: new Date('2026-01-01T00:00:00Z'),
            created_at: new Date('2026-01-01T00:00:00Z')
          }]
        };
      }
      return { rows: [], rowCount: 0 };
    }
  };
  const service = createNotificationsService({
    repository: {
      transaction(callback) {
        return callback(client);
      }
    },
    config: { deviceTokenEncryptionKey: encryptionKey }
  });
  const response = await service.registerDevice(
    '00000000-0000-4000-8000-000000000002',
    {
      deviceToken,
      platform: 'ANDROID',
      deviceIdentifier: 'phone-1',
      appVersion: '1.0'
    }
  );
  assert.equal(response.device.platform, 'ANDROID');
  assert.equal(response.device.tokenSuffix, `...${deviceToken.slice(-6)}`);
  assert.equal(JSON.stringify(response).includes(deviceToken), false);
  const insert = statements.find(({ sql }) => sql.includes('INSERT INTO device_tokens'));
  assert.notEqual(insert.values[1], deviceToken);
  assert.notEqual(insert.values[2], deviceToken);
  assert.match(insert.sql, /ON CONFLICT \(token_hash\)/);
  assert.ok(statements.some(({ sql }) => sql.includes('device_identifier = \$2')));
  await assert.rejects(
    service.registerDevice('user-id', { deviceToken, platform: 'web', userId: 'forged-user' }),
    /unsupported fields/
  );
});

test('device APIs require authentication and preserve ownership scoping', async () => {
  const app = express();
  app.use(createNotificationsRouter({
    service: {
      registerDevice: async () => assert.fail('Unauthenticated request reached the service'),
      listDevices: async () => assert.fail('Unauthenticated request reached the service'),
      deactivateDevice: async () => assert.fail('Unauthenticated request reached the service'),
      listNotifications: async () => assert.fail('Unauthenticated request reached the service'),
      unreadCount: async () => assert.fail('Unauthenticated request reached the service'),
      markAllRead: async () => assert.fail('Unauthenticated request reached the service'),
      markNotificationRead: async () => assert.fail('Unauthenticated request reached the service')
    },
    repository: {
      findUserForAuthentication: async () => null,
      getRoles: async () => []
    },
    config: {
      accessSecret: 'a'.repeat(32),
      issuer: 'sahayi-test',
      audience: 'sahayi-test'
    }
  }));
  await request(app)
    .post('/devices/register')
    .send({ deviceToken, platform: 'ANDROID' })
    .expect(401);
  await request(app).get('/notifications').expect(401);
  await request(app).get('/notifications/unread-count').expect(401);
  await request(app).patch('/notifications/read-all').expect(401);
  await request(app)
    .patch('/notifications/00000000-0000-4000-8000-000000000001/read')
    .expect(401);
});

test('device listing never selects the ciphertext and deactivation is owner-scoped', async () => {
  const statements = [];
  const service = createNotificationsService({
    repository: {
      async query(sql, values) {
        statements.push({ sql, values });
        if (sql.includes('FROM device_tokens')) {
          return {
            rows: [{
              id: '00000000-0000-4000-8000-000000000003',
              platform: 'web',
              token_hint: 'abcdef',
              device_identifier: null,
              app_version: null,
              description: null,
              active: true,
              last_seen_at: new Date(),
              created_at: new Date(),
              total_count: '1'
            }]
          };
        }
        return { rows: [], rowCount: 0 };
      },
      transaction(callback) {
        return callback({
          query: async (sql, values) => {
            statements.push({ sql, values });
            return { rows: [], rowCount: 0 };
          }
        });
      }
    },
    config: { deviceTokenEncryptionKey: encryptionKey }
  });
  const listed = await service.listDevices('current-user', {});
  assert.equal(listed.devices[0].tokenSuffix, '...abcdef');
  assert.equal(Object.hasOwn(listed.devices[0], 'deviceToken'), false);
  assert.doesNotMatch(statements[0].sql, /SELECT .*device_token[, ]/s);
  await assert.rejects(
    service.deactivateDevice(
      'current-user',
      '00000000-0000-4000-8000-000000000003'
    ),
    (error) => error instanceof AuthError && error.status === 404
  );
  const deactivation = statements.at(-1);
  assert.match(deactivation.sql, /WHERE id = \$1 AND user_id = \$2/);
  assert.equal(deactivation.values[1], 'current-user');
});

test('notification inbox, unread count, and read operations are scoped to the authenticated user', async () => {
  const statements = [];
  const notificationId = '00000000-0000-4000-8000-000000000004';
  const service = createNotificationsService({
    repository: {
      async query(sql, values) {
        statements.push({ sql, values });
        if (sql.includes('SELECT id, notification_type')) {
          return {
            rows: [{
              id: notificationId,
              notification_type: 'job_updated',
              title: 'Job updated',
              body: 'Review the job.',
              reference_type: 'job',
              reference_id: '00000000-0000-4000-8000-000000000005',
              occurrence_id: null,
              read_at: null,
              push_status: 'pending',
              created_at: new Date('2027-01-01T00:00:00Z'),
              total_count: '1'
            }]
          };
        }
        if (sql.includes('RETURNING id, read_at')) {
          return { rows: [{ id: notificationId, read_at: new Date() }] };
        }
        if (sql.includes('SELECT count(*)')) return { rows: [{ count: '1' }] };
        if (sql.includes('UPDATE notifications')) return { rowCount: 1, rows: [] };
        throw new Error('Unexpected notification query');
      }
    },
    config: {}
  });

  const inbox = await service.listNotifications('current-user', { unreadOnly: 'true' });
  assert.equal(inbox.notifications.length, 1);
  assert.equal(inbox.notifications[0].id, notificationId);
  assert.equal(statements[0].values[0], 'current-user');
  assert.equal(statements[0].values[1], true);
  assert.match(statements[0].sql, /recipient_user_id = \$1/);
  await assert.rejects(service.listNotifications('current-user', { unreadOnly: 'yes' }), /unreadOnly/);

  assert.deepEqual(await service.unreadCount('current-user'), { unreadCount: 1 });
  assert.deepEqual(await service.markAllRead('current-user'), { updated: 1 });
  const readResult = await service.markNotificationRead('current-user', notificationId);
  assert.equal(readResult.id, notificationId);
  const read = statements.find(({ sql }) => sql.includes('RETURNING id, read_at'));
  assert.match(read.sql, /WHERE id = \$1 AND recipient_user_id = \$2/);
  assert.deepEqual(read.values, [notificationId, 'current-user']);
});

test('FCM client initializes lazily once and never requires credentials at API startup', async () => {
  let initializations = 0;
  const client = createFcmClient({
    config: workerConfig,
    messagingFactory: async () => {
      initializations += 1;
      return { sendEach: async (messages) => ({ responses: messages.map(() => ({ success: true })) }) };
    }
  });
  await client.sendEach([{}]);
  await client.sendEach([{}]);
  assert.equal(initializations, 1);

  const unavailable = createFcmClient({
    config: getNotificationConfig({ NODE_ENV: 'development' }),
    messagingFactory: async () => assert.fail('Missing configuration initialized Firebase')
  });
  await assert.rejects(
    unavailable.sendEach([{}]),
    (error) => error.code === 'fcm/not-configured'
  );
});

test('push payloads use fixed safe copy and only notification/job/occurrence identifiers', () => {
  const payload = buildPushMessage({
    notification_id: 'notification-id',
    notification_type: 'job_updated',
    title: 'Private address: 10 Example Street',
    body: 'Private contact person@example.invalid',
    reference_type: 'job',
    reference_id: 'job-id',
    occurrence_id: 'occurrence-id'
  }, deviceToken);
  const serialized = JSON.stringify(payload);
  assert.equal(payload.notification.title, 'Job updated');
  assert.equal(payload.data.jobId, 'job-id');
  assert.equal(payload.data.occurrenceId, 'occurrence-id');
  assert.equal(serialized.includes('10 Example Street'), false);
  assert.equal(serialized.includes('person@example.invalid'), false);
  assert.equal(serialized.includes(deviceToken), true);
});

test('worker tracks sent, transient, permanent, invalid-token, and exhausted deliveries', async () => {
  const tokenCrypto = createDeviceTokenCrypto(encryptionKey);
  const encryptedToken = tokenCrypto.encrypt(deviceToken);
  const deliveries = [
    { id: 'delivery-1', notification_id: 'n1', notification_type: 'job_updated', reference_type: 'job', reference_id: 'j1', attempt_count: 1, encrypted_device_token: encryptedToken },
    { id: 'delivery-2', notification_id: 'n2', notification_type: 'job_cancelled', reference_type: 'job', reference_id: 'j2', attempt_count: 1, encrypted_device_token: encryptedToken },
    { id: 'delivery-3', notification_id: 'n3', notification_type: 'job_updated', reference_type: 'job', reference_id: 'j3', attempt_count: 1, encrypted_device_token: encryptedToken }
  ];
  const finished = [];
  const worker = createNotificationWorker({
    repository: {
      async claimDeliveries() { return deliveries; },
      async finishDelivery(outcome) {
        finished.push(outcome);
        return true;
      }
    },
    fcm: {
      async sendEach(messages) {
        assert.equal(messages.length, 3);
        return {
          responses: [
            { success: true, messageId: 'provider-message-id' },
            { success: false, error: { code: 'messaging/registration-token-not-registered' } },
            { success: false, error: { code: 'messaging/unavailable' } }
          ]
        };
      }
    },
    config: workerConfig,
    workerId: 'worker-1',
    clock: () => new Date('2026-12-01T00:00:00Z')
  });
  const result = await worker.processBatch();
  assert.deepEqual(result, { claimed: 3, sent: 1, retried: 1, failed: 1, expired: 0 });
  assert.deepEqual(finished.map(({ status }) => status), ['sent', 'failed', 'pending']);
  assert.equal(finished[1].deactivateToken, true);
  assert.equal(finished[2].errorCategory, 'provider_unavailable');
  assert.equal(finished[2].retryAt.toISOString(), '2026-12-01T00:00:05.000Z');
  assert.equal(finished[0].providerMessageId, 'provider-message-id');
});

test('worker bounds retries, classifies invalid payloads, and rejects unsafe startup configuration', async () => {
  assert.deepEqual(
    classifyFcmError({ code: 'messaging/invalid-argument' }),
    { permanent: true, category: 'invalid_payload', deactivateToken: false }
  );
  const finished = [];
  const worker = createNotificationWorker({
    repository: {
      async claimDeliveries() {
        return [{
          id: 'delivery-1',
          notification_id: 'n1',
          notification_type: 'job_updated',
          reference_type: 'job',
          reference_id: 'j1',
          attempt_count: workerConfig.maxRetries,
          encrypted_device_token: createDeviceTokenCrypto(encryptionKey).encrypt(deviceToken)
        }];
      },
      async finishDelivery(outcome) {
        finished.push(outcome);
        return true;
      }
    },
    fcm: {
      async sendEach() {
        return { responses: [{ success: false, error: { code: 'messaging/unavailable' } }] };
      }
    },
    config: workerConfig
  });
  const result = await worker.processBatch();
  assert.equal(result.expired, 1);
  assert.equal(finished[0].status, 'expired');
  assert.equal(finished[0].errorCategory, 'retry_limit_exceeded');
  assert.throws(() => createNotificationWorker({
    repository: {},
    fcm: {},
    config: { ...workerConfig, deviceTokenEncryptionKey: '' }
  }), /requires enabled FCM credentials/);
});
