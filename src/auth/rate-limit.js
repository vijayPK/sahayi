import { createHmac } from 'node:crypto';

let cleanupCounter = 0;

function hashBucket(secret, action, key) {
  return createHmac('sha256', secret)
    .update(`${action}:${key}`)
    .digest('hex');
}

function requestIdentity(req) {
  const identifier = typeof req.body?.identifier === 'string'
    ? req.body.identifier
    : typeof req.body?.email === 'string'
      ? req.body.email
      : '';
  return identifier.trim().toLowerCase().slice(0, 254);
}

export function createAuthRateLimiter({
  database,
  config,
  action,
  limit,
  windowMs
}) {
  return async function authRateLimit(req, res, next) {
    const keys = new Set([
      `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`,
      ...(requestIdentity(req) ? [`identity:${requestIdentity(req)}`] : [])
    ]);

    for (const key of keys) {
      const bucketHash = hashBucket(config.rateLimitSecret, action, key);
      const { rows } = await database.query(
        `INSERT INTO auth_rate_limits (
           bucket_hash, attempts, window_started_at, expires_at
         )
        VALUES ($1, 1, NOW(), NOW() + ($2 * INTERVAL '1 millisecond'))
         ON CONFLICT (bucket_hash) DO UPDATE
         SET attempts = CASE
               WHEN auth_rate_limits.expires_at <= NOW() THEN 1
               ELSE auth_rate_limits.attempts + 1
             END,
             window_started_at = CASE
               WHEN auth_rate_limits.expires_at <= NOW() THEN NOW()
               ELSE auth_rate_limits.window_started_at
             END,
             expires_at = CASE
               WHEN auth_rate_limits.expires_at <= NOW() THEN EXCLUDED.expires_at
               ELSE auth_rate_limits.expires_at
             END
         RETURNING attempts`,
        [bucketHash, windowMs]
      );
      if (rows[0].attempts > limit) {
        res.set('Retry-After', String(Math.ceil(windowMs / 1000)));
        res.status(429).json({
          error: 'Too many requests',
          code: 'rate_limit_exceeded'
        });
        return;
      }
    }

    cleanupCounter += 1;
    if (cleanupCounter % 128 === 0) {
      await database.query('DELETE FROM auth_rate_limits WHERE expires_at <= NOW()');
    }
    next();
  };
}
