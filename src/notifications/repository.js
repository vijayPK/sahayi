import { pool, withTransaction } from '../db.js';

async function refreshNotificationStatuses(client, notificationIds) {
  const ids = [...new Set(notificationIds)];
  if (ids.length === 0) return;
  await client.query(
    `UPDATE notifications AS n
     SET push_status = CASE
           WHEN EXISTS (
             SELECT 1 FROM notification_deliveries AS d
             WHERE d.notification_id = n.id
               AND d.status IN ('pending', 'processing')
           ) THEN 'pending'
           WHEN EXISTS (
             SELECT 1 FROM notification_deliveries AS d
             WHERE d.notification_id = n.id AND d.status = 'sent'
           ) THEN 'sent'
           ELSE 'failed'
         END,
         push_sent_at = CASE
           WHEN EXISTS (
             SELECT 1 FROM notification_deliveries AS d
             WHERE d.notification_id = n.id AND d.status = 'sent'
           ) THEN COALESCE(n.push_sent_at, NOW())
           ELSE n.push_sent_at
         END
     WHERE n.id = ANY($1::uuid[])`,
    [ids]
  );
}

export function createNotificationsRepository(database = pool) {
  return {
    query(sql, values) {
      return database.query(sql, values);
    },

    transaction(callback) {
      return withTransaction(callback, database);
    },

    async claimDeliveries({ batchSize, maxRetries, processingLockSeconds, workerId }) {
      return withTransaction(async (client) => {
        const expired = await client.query(
          `UPDATE notification_deliveries
           SET status = 'expired', error_category = 'retry_limit_exceeded',
               locked_at = NULL, worker_id = NULL, updated_at = NOW()
           WHERE status = 'processing'
             AND locked_at < NOW() - ($1::integer * INTERVAL '1 second')
             AND attempt_count >= $2
           RETURNING notification_id`,
          [processingLockSeconds, maxRetries]
        );
        await refreshNotificationStatuses(
          client,
          expired.rows.map(({ notification_id: id }) => id)
        );

        const ineligible = await client.query(
          `UPDATE notification_deliveries AS d
           SET status = 'failed', error_category = 'device_deactivated',
               locked_at = NULL, worker_id = NULL, updated_at = NOW()
           WHERE (
             d.status = 'pending'
             OR (
               d.status = 'processing'
               AND d.locked_at < NOW() - ($1::integer * INTERVAL '1 second')
             )
           )
             AND (
               d.device_token_id IS NULL
               OR NOT EXISTS (
                 SELECT 1 FROM device_tokens AS dt
                 WHERE dt.id = d.device_token_id
                   AND dt.active AND dt.token_hash IS NOT NULL
                   AND dt.user_id = d.recipient_user_id
               )
             )
           RETURNING d.notification_id`,
          [processingLockSeconds]
        );
        await refreshNotificationStatuses(
          client,
          ineligible.rows.map(({ notification_id: id }) => id)
        );

        const claimed = await client.query(
          `WITH candidates AS (
             SELECT d.id
             FROM notification_deliveries AS d
             JOIN device_tokens AS dt ON dt.id = d.device_token_id
             WHERE dt.active
               AND dt.token_hash IS NOT NULL
               AND dt.user_id = d.recipient_user_id
               AND (
                 (d.status = 'pending' AND d.next_retry_at <= NOW())
                 OR (
                   d.status = 'processing'
                   AND d.locked_at < NOW() - ($3::integer * INTERVAL '1 second')
                   AND d.attempt_count < $2
                 )
               )
             ORDER BY d.next_retry_at, d.created_at, d.id
               LIMIT $1
             FOR UPDATE OF d SKIP LOCKED
           ),
           claimed AS (
             UPDATE notification_deliveries AS d
             SET status = 'processing',
                 attempt_count = d.attempt_count + 1,
                 last_attempt_at = NOW(),
                 locked_at = NOW(),
                 worker_id = $4,
                 updated_at = NOW()
             FROM candidates AS c
             WHERE d.id = c.id
             RETURNING d.id, d.notification_id, d.device_token_id,
                       d.recipient_user_id, d.attempt_count, d.created_at
           )
           SELECT c.id, c.notification_id, c.device_token_id,
                  c.recipient_user_id, c.attempt_count,
                  dt.device_token AS encrypted_device_token,
                  n.notification_type, n.title, n.body,
                  n.reference_type, n.reference_id, n.occurrence_id
           FROM claimed AS c
           JOIN device_tokens AS dt ON dt.id = c.device_token_id
           JOIN notifications AS n ON n.id = c.notification_id
           WHERE dt.active AND dt.user_id = c.recipient_user_id
           ORDER BY c.created_at, c.id`,
          [batchSize, maxRetries, processingLockSeconds, workerId]
        );
        return claimed.rows;
      }, database);
    },

    async finishDelivery({
      deliveryId,
      workerId,
      status,
      providerMessageId = null,
      errorCategory = null,
      retryAt = null,
      deactivateToken = false
    }) {
      return withTransaction(async (client) => {
        const ownership = await client.query(
          `SELECT device_token_id
           FROM notification_deliveries
           WHERE id = $1 AND worker_id = $2 AND status = 'processing'
           FOR UPDATE`,
          [deliveryId, workerId]
        );
        if (!ownership.rows[0]) return false;
        if (deactivateToken) {
          await client.query(
            `UPDATE device_tokens
             SET active = FALSE, deactivated_at = COALESCE(deactivated_at, NOW()),
                 updated_at = NOW()
             WHERE id = $1`,
            [ownership.rows[0].device_token_id]
          );
        }
        const updated = await client.query(
          `UPDATE notification_deliveries
           SET status = $3,
               provider_message_id = $4,
               error_category = $5,
               next_retry_at = COALESCE($6, next_retry_at),
               locked_at = NULL,
               worker_id = NULL,
               updated_at = NOW()
           WHERE id = $1 AND worker_id = $2 AND status = 'processing'
           RETURNING notification_id`,
          [deliveryId, workerId, status, providerMessageId, errorCategory, retryAt]
        );
        if (!updated.rows[0]) return false;
        await refreshNotificationStatuses(client, [updated.rows[0].notification_id]);
        return true;
      }, database);
    }
  };
}
