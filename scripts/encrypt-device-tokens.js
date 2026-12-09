import { pool } from '../src/db.js';
import { getNotificationConfig } from '../src/notifications/config.js';
import { createDeviceTokenCrypto } from '../src/notifications/device-token-crypto.js';

async function main() {
  const config = getNotificationConfig();
  const tokenCrypto = createDeviceTokenCrypto(config.deviceTokenEncryptionKey);
  let converted = 0;
  for (;;) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `SELECT id, device_token
         FROM device_tokens
        WHERE token_encrypted_at IS NULL
         ORDER BY created_at, id
         LIMIT 100
         FOR UPDATE SKIP LOCKED`
      );
      if (rows.length === 0) {
        await client.query('COMMIT');
        break;
      }
      for (const row of rows) {
        const token = row.device_token;
        if (typeof token !== 'string' || token.length < 20 || token.length > 4096) {
          throw new Error('A legacy device-token record is invalid; no token value was logged');
        }
        const tokenHash = tokenCrypto.hash(token);
        const duplicate = await client.query(
          'SELECT id FROM device_tokens WHERE token_hash = $1 AND id <> $2',
          [tokenHash, row.id]
        );
        if (duplicate.rows[0]) {
          await client.query(
            `UPDATE device_tokens
             SET device_token = $2, token_hint = $3, token_encrypted_at = NOW(),
                 active = FALSE, deactivated_at = COALESCE(deactivated_at, NOW()),
                 updated_at = NOW()
             WHERE id = $1`,
            [row.id, tokenCrypto.encrypt(token), token.slice(-6)]
          );
        } else {
          await client.query(
            `UPDATE device_tokens
             SET device_token = $2, token_hash = $3, token_hint = $4,
                 token_encrypted_at = NOW(), updated_at = NOW()
             WHERE id = $1`,
            [row.id, tokenCrypto.encrypt(token), tokenHash, token.slice(-6)]
          );
        }
        converted += 1;
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  console.log(JSON.stringify({ event: 'device_tokens_encrypted', converted }));
}

try {
  await main();
} catch (error) {
  const code = typeof error.code === 'string' ? error.code : 'unknown';
  console.error(JSON.stringify({ event: 'device_token_encryption_failed', code }));
  process.exitCode = 1;
} finally {
  await pool.end();
}
