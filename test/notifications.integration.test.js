import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createNotificationsRepository } from '../src/notifications/repository.js';

const enabled = process.env.RUN_NOTIFICATION_INTEGRATION_TESTS === 'true'
  && Boolean(process.env.TEST_DATABASE_URL);

if (!enabled) {
  console.warn(
    'Notification worker concurrency test not run: opt in with RUN_NOTIFICATION_INTEGRATION_TESTS=true and a disposable loopback TEST_DATABASE_URL after migrations 001-005.'
  );
}

let connectionString;
if (enabled) {
  const parsed = new URL(process.env.TEST_DATABASE_URL);
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname)) {
    throw new Error('Notification integration tests only allow a loopback test database host');
  }
  if (process.env.TEST_DATABASE_URL === process.env.DATABASE_URL) {
    throw new Error('Notification integration database must differ from DATABASE_URL');
  }
  connectionString = process.env.TEST_DATABASE_URL;
}

const { Pool } = pg;

test('database trigger queues once and concurrent workers cannot claim a delivery twice', {
  skip: !enabled && 'Opt in with a disposable loopback TEST_DATABASE_URL and migrations 001-005'
}, async () => {
  const database = new Pool({ connectionString, ssl: false, max: 8, connectionTimeoutMillis: 3000 });
  const userId = randomUUID();
  const tokenId = randomUUID();
  const notificationId = randomUUID();
  const suffix = userId.replaceAll('-', '');
  const email = `${userId}@example.invalid`;
  const mobile = `+1555${userId.replace(/\D/g, '').padEnd(10, '0').slice(0, 10)}`;
  let workerId;

  try {
    const schema = await database.query(`
      SELECT to_regclass('public.notification_deliveries') IS NOT NULL AS deliveries,
             to_regprocedure('enqueue_notification_deliveries()') IS NOT NULL AS enqueue_trigger,
             EXISTS (
               SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public'
                 AND table_name = 'device_tokens'
                 AND column_name = 'token_hash'
             ) AS encrypted_token_columns
    `);
    assert.deepEqual(schema.rows[0], {
      deliveries: true,
      enqueue_trigger: true,
      encrypted_token_columns: true
    }, 'Apply migrations 001-005 to the disposable test database');

    await database.query(
      `INSERT INTO users (
         id, full_name, email, mobile_number, password_hash, email_verified
       )
       VALUES ($1, 'Notification Integration', $2, $3, 'integration-test-hash', TRUE)`,
      [userId, email, mobile]
    );
    await database.query(
      `INSERT INTO device_tokens (
         id, user_id, device_token, token_hash, token_hint, platform
       )
       VALUES ($1, $2, 'v1.integration-test-ciphertext', $3, 'test42', 'android')`,
      [tokenId, userId, `${suffix}${suffix}`]
    );
    await database.query(
      `INSERT INTO notifications (
         id, recipient_user_id, notification_type, title, body,
         reference_type, reference_id, dedupe_key
       )
       VALUES ($1, $2, 'job_updated', 'Job updated', 'Review the job.',
               'job', $3, $4)`,
      [notificationId, userId, randomUUID(), `integration:${notificationId}`]
    );
    const duplicate = await database.query(
      `INSERT INTO notifications (
         recipient_user_id, notification_type, title, body, reference_type,
         reference_id, dedupe_key
       )
       VALUES ($1, 'job_updated', 'Job updated', 'Review the job.',
               'job', $2, $3)
       ON CONFLICT (recipient_user_id, dedupe_key)
         WHERE dedupe_key IS NOT NULL DO NOTHING`,
      [userId, randomUUID(), `integration:${notificationId}`]
    );
    assert.equal(duplicate.rowCount, 0);

    const repository = createNotificationsRepository(database);
    const firstWorkerId = randomUUID();
    const secondWorkerId = randomUUID();
    const claimInput = {
      batchSize: 1,
      maxRetries: 3,
      processingLockSeconds: 300
    };
    const [first, second] = await Promise.all([
      repository.claimDeliveries({ ...claimInput, workerId: firstWorkerId }),
      repository.claimDeliveries({ ...claimInput, workerId: secondWorkerId })
    ]);
    assert.equal(first.length + second.length, 1);
    const claim = first[0] || second[0];
    assert.equal(claim.attempt_count, 1);
    workerId = first.length > 0 ? firstWorkerId : secondWorkerId;
    const result = await repository.finishDelivery({
      deliveryId: claim.id,
      workerId,
      status: 'sent',
      providerMessageId: 'integration-provider-message'
    });
    assert.equal(result, true);

    const final = await database.query(
      `SELECT n.push_status, count(d.id) AS delivery_count,
              count(*) FILTER (WHERE d.status = 'sent') AS sent_count
       FROM notifications AS n
       JOIN notification_deliveries AS d ON d.notification_id = n.id
       WHERE n.id = $1
       GROUP BY n.id`,
      [notificationId]
    );
    assert.equal(final.rows[0].push_status, 'sent');
    assert.equal(Number(final.rows[0].delivery_count), 1);
    assert.equal(Number(final.rows[0].sent_count), 1);
  } finally {
    try {
      await database.query('DELETE FROM users WHERE id = $1', [userId]);
    } finally {
      await database.end();
    }
  }
});
