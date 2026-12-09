function positiveInteger(value, name, fallback, maximum) {
  const parsed = Number(value || fallback);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > maximum) {
    throw new Error(`${name} must be a positive integer no greater than ${maximum}`);
  }
  return parsed;
}

function booleanValue(value, name, fallback = false) {
  if (value === undefined || value === '') return fallback;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`${name} must be true or false`);
}

export function getNotificationConfig(env = process.env) {
  const useApplicationDefault = booleanValue(
    env.FIREBASE_USE_APPLICATION_DEFAULT,
    'FIREBASE_USE_APPLICATION_DEFAULT'
  );
  const enabled = booleanValue(env.FCM_ENABLED, 'FCM_ENABLED');
  const projectId = env.FIREBASE_PROJECT_ID || '';
  const clientEmail = env.FIREBASE_CLIENT_EMAIL || '';
  const privateKey = (env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  const deviceTokenEncryptionKey = env.DEVICE_TOKEN_ENCRYPTION_KEY || '';
  const nodeEnv = env.NODE_ENV || 'development';

  const firebaseConfigured = Boolean(
    projectId && (useApplicationDefault || (clientEmail && privateKey))
  );
  const issues = [];
  if (nodeEnv === 'production' && !enabled) issues.push('FCM_ENABLED');
  if (enabled && !projectId) issues.push('FIREBASE_PROJECT_ID');
  if (enabled && !useApplicationDefault && !clientEmail) {
    issues.push('FIREBASE_CLIENT_EMAIL');
  }
  if (enabled && !useApplicationDefault && !privateKey) {
    issues.push('FIREBASE_PRIVATE_KEY');
  }
  if (nodeEnv === 'production' && !deviceTokenEncryptionKey) {
    issues.push('DEVICE_TOKEN_ENCRYPTION_KEY');
  }
  if (deviceTokenEncryptionKey) {
    let decoded;
    try {
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(deviceTokenEncryptionKey)) {
        throw new Error('invalid base64');
      }
      decoded = Buffer.from(deviceTokenEncryptionKey, 'base64');
    } catch {
      throw new Error('DEVICE_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key');
    }
    if (decoded.length !== 32) {
      throw new Error('DEVICE_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key');
    }
  }

  return {
    enabled,
    firebaseConfigured,
    projectId,
    clientEmail,
    privateKey,
    useApplicationDefault,
    deviceTokenEncryptionKey,
    maxRetries: positiveInteger(env.FCM_MAX_RETRIES, 'FCM_MAX_RETRIES', 5, 12),
    batchSize: positiveInteger(env.FCM_BATCH_SIZE, 'FCM_BATCH_SIZE', 100, 500),
    pollIntervalMs: positiveInteger(
      env.FCM_POLL_INTERVAL_MS,
      'FCM_POLL_INTERVAL_MS',
      2000,
      60000
    ),
    processingLockSeconds: positiveInteger(
      env.FCM_PROCESSING_LOCK_SECONDS,
      'FCM_PROCESSING_LOCK_SECONDS',
      300,
      3600
    ),
    healthPort: positiveInteger(
      env.FCM_WORKER_HEALTH_PORT,
      'FCM_WORKER_HEALTH_PORT',
      9090,
      65535
    ),
    retryBaseDelayMs: positiveInteger(
      env.FCM_RETRY_BASE_DELAY_MS,
      'FCM_RETRY_BASE_DELAY_MS',
      5000,
      3600000
    ),
    issues: [...new Set(issues)]
  };
}
