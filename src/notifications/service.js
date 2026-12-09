import { AuthError, badRequest } from '../auth/errors.js';
import { validateJobId, validatePagination } from '../jobs/validation.js';
import { createDeviceTokenCrypto } from './device-token-crypto.js';

const deviceIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedPlatforms = new Set(['android', 'ios', 'web']);

function validateDeviceRequest(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Device registration must be an object');
  }
  const allowedFields = new Set([
    'deviceToken', 'platform', 'deviceIdentifier', 'appVersion', 'description'
  ]);
  if (Object.keys(body).some((key) => !allowedFields.has(key))) {
    throw badRequest('Device registration contains unsupported fields');
  }
  if (typeof body.deviceToken !== 'string') {
    throw badRequest('deviceToken must be text');
  }
  const deviceToken = body.deviceToken.trim();
  if (deviceToken.length < 20 || deviceToken.length > 4096 || /\s/.test(deviceToken)) {
    throw badRequest('deviceToken must be 20 to 4096 characters without whitespace');
  }
  if (typeof body.platform !== 'string'
      || !allowedPlatforms.has(body.platform.toLowerCase())) {
    throw badRequest('platform must be ANDROID, IOS, or WEB');
  }
  const optionalText = (value, label, max) => {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string' || value.trim().length > max) {
      throw badRequest(`${label} must be text no longer than ${max} characters`);
    }
    return value.trim() || null;
  };
  return {
    deviceToken,
    platform: body.platform.toLowerCase(),
    deviceIdentifier: optionalText(body.deviceIdentifier, 'deviceIdentifier', 200),
    appVersion: optionalText(body.appVersion, 'appVersion', 80),
    description: optionalText(body.description, 'description', 160)
  };
}

function safeDevice(row) {
  return {
    id: row.id,
    platform: row.platform.toUpperCase(),
    tokenSuffix: row.token_hint ? `...${row.token_hint}` : null,
    deviceIdentifier: row.device_identifier,
    appVersion: row.app_version,
    description: row.description,
    active: row.active,
    lastSeenAt: row.last_seen_at,
    createdAt: row.created_at
  };
}

export function createNotificationsService({ repository, config }) {
  const tokenCrypto = config.deviceTokenEncryptionKey
    ? createDeviceTokenCrypto(config.deviceTokenEncryptionKey)
    : null;

  function requireTokenEncryption() {
    if (!tokenCrypto) {
      throw new AuthError(
        503,
        'device_storage_unavailable',
        'Secure device-token storage is not configured'
      );
    }
  }

  return {
    async registerDevice(userId, body) {
      requireTokenEncryption();
      const device = validateDeviceRequest(body);
      const tokenHash = tokenCrypto.hash(device.deviceToken);
      const encryptedToken = tokenCrypto.encrypt(device.deviceToken);
      return repository.transaction(async (client) => {
        if (device.deviceIdentifier) {
          await client.query(
            `UPDATE device_tokens
             SET active = FALSE, deactivated_at = NOW(), updated_at = NOW()
             WHERE user_id = $1
               AND device_identifier = $2
               AND active
               AND token_hash IS DISTINCT FROM $3`,
            [userId, device.deviceIdentifier, tokenHash]
          );
        }
        const result = await client.query(
          `INSERT INTO device_tokens (
             user_id, device_token, token_hash, token_hint, platform,
             device_identifier, app_version, description, active,
             token_encrypted_at, deactivated_at, last_seen_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, NOW(), NULL, NOW())
           ON CONFLICT (token_hash) WHERE token_hash IS NOT NULL
           DO UPDATE SET
             user_id = EXCLUDED.user_id,
             device_token = EXCLUDED.device_token,
             token_hint = EXCLUDED.token_hint,
             platform = EXCLUDED.platform,
             device_identifier = EXCLUDED.device_identifier,
             app_version = EXCLUDED.app_version,
             description = EXCLUDED.description,
             active = TRUE,
             token_encrypted_at = NOW(),
             deactivated_at = NULL,
             last_seen_at = NOW(),
             updated_at = NOW()
           RETURNING id, platform, token_hint, device_identifier,
                     app_version, description, active, last_seen_at, created_at`,
          [
            userId,
            encryptedToken,
            tokenHash,
            device.deviceToken.slice(-6),
            device.platform,
            device.deviceIdentifier,
            device.appVersion,
            device.description
          ]
        );
        const currentDevice = result.rows[0];
        return { device: safeDevice(currentDevice) };
      });
    },

    async listDevices(userId, query) {
      const { page, limit, offset } = validatePagination(query, { defaultLimit: 20, maxLimit: 100 });
      const { rows } = await repository.query(
        `SELECT id, platform, token_hint, device_identifier, app_version,
                description, active, last_seen_at, created_at,
                count(*) OVER() AS total_count
         FROM device_tokens
         WHERE user_id = $1
         ORDER BY active DESC, last_seen_at DESC, id
         LIMIT $2 OFFSET $3`,
        [userId, limit, offset]
      );
      const count = rows.length > 0
        ? rows[0].total_count
        : (await repository.query(
          'SELECT count(*) FROM device_tokens WHERE user_id = $1',
          [userId]
        )).rows[0].count;
      return {
        devices: rows.map(safeDevice),
        page,
        limit,
        total: Number(count)
      };
    },

    async deactivateDevice(userId, deviceId) {
      if (typeof deviceId !== 'string' || !deviceIdPattern.test(deviceId)) {
        throw badRequest('deviceId must be a UUID');
      }
      return repository.transaction(async (client) => {
        const result = await client.query(
          `UPDATE device_tokens
           SET active = FALSE, deactivated_at = COALESCE(deactivated_at, NOW()),
               updated_at = NOW()
           WHERE id = $1 AND user_id = $2 AND active
           RETURNING id`,
          [deviceId, userId]
        );
        if (!result.rows[0]) {
          throw new AuthError(404, 'device_not_found', 'Device not found');
        }
        return { deviceId, active: false };
      });
    },

    async unreadCount(userId) {
      const { rows } = await repository.query(
        'SELECT count(*) FROM notifications WHERE recipient_user_id = $1 AND read_at IS NULL',
        [userId]
      );
      return { unreadCount: Number(rows[0].count) };
    },

    async markAllRead(userId) {
      const { rowCount } = await repository.query(
        `UPDATE notifications
         SET read_at = NOW()
         WHERE recipient_user_id = $1 AND read_at IS NULL`,
        [userId]
      );
      return { updated: rowCount };
    },

    async listNotifications(userId, query) {
      const { page, limit, offset } = validatePagination(query);
      const unreadOnly = query.unreadOnly === undefined
        ? false
        : query.unreadOnly === 'true';
      if (query.unreadOnly !== undefined && !['true', 'false'].includes(query.unreadOnly)) {
        throw badRequest('unreadOnly must be true or false');
      }
      const { rows } = await repository.query(
        `SELECT id, notification_type, title, body, reference_type,
                reference_id, occurrence_id, read_at, push_status, created_at,
                count(*) OVER() AS total_count
         FROM notifications
         WHERE recipient_user_id = $1
           AND (NOT $2::boolean OR read_at IS NULL)
         ORDER BY created_at DESC, id DESC
         LIMIT $3 OFFSET $4`,
        [userId, unreadOnly, limit, offset]
      );
      const count = rows.length > 0
        ? rows[0].total_count
        : (await repository.query(
          `SELECT count(*) FROM notifications
           WHERE recipient_user_id = $1
             AND (NOT $2::boolean OR read_at IS NULL)`,
          [userId, unreadOnly]
        )).rows[0].count;
      return {
        notifications: rows.map((row) => ({
          id: row.id,
          type: row.notification_type,
          title: row.title,
          body: row.body,
          referenceType: row.reference_type,
          referenceId: row.reference_id,
          occurrenceId: row.occurrence_id,
          readAt: row.read_at,
          pushStatus: row.push_status,
          createdAt: row.created_at
        })),
        page,
        limit,
        total: Number(count)
      };
    },

    async markNotificationRead(userId, notificationId) {
      const id = validateJobId(notificationId, 'notificationId');
      const { rows } = await repository.query(
        `UPDATE notifications
         SET read_at = COALESCE(read_at, NOW())
         WHERE id = $1 AND recipient_user_id = $2
         RETURNING id, read_at`,
        [id, userId]
      );
      if (!rows[0]) {
        throw new AuthError(404, 'notification_not_found', 'Notification not found');
      }
      return { id: rows[0].id, readAt: rows[0].read_at };
    }
  };
}
