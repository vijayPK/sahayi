const requiredInProduction = [
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'RATE_LIMIT_SECRET'
];

function tokenExpiry(value, name, fallback) {
  const expiry = value || fallback;
  if (!/^[1-9]\d*[smhd]$/.test(expiry)) {
    throw new Error(`${name} must use a positive duration such as 15m or 7d`);
  }
  return expiry;
}

function positiveInteger(value, name, fallback) {
  const parsed = Number(value || fallback);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return parsed;
}

export function getDatabaseConfig(env = process.env) {
  const hasConnectionString = Boolean(env.DATABASE_URL);
  const individualFields = {
    DB_HOST: env.DB_HOST,
    DB_NAME: env.DB_NAME,
    DB_USER: env.DB_USER,
    DB_PASSWORD: env.DB_PASSWORD
  };
  const hasIndividualFields = Object.values(individualFields).some(Boolean);

  if (!hasConnectionString && hasIndividualFields) {
    const missing = Object.entries(individualFields)
      .filter(([, value]) => !value)
      .map(([name]) => name);
    if (missing.length > 0) {
      throw new Error(`Missing database configuration: ${missing.join(', ')}`);
    }
  }

  if (env.NODE_ENV === 'production' && !hasConnectionString && !hasIndividualFields) {
    throw new Error('DATABASE_URL or complete DB_HOST/DB_NAME/DB_USER/DB_PASSWORD settings are required');
  }

  const sslValue = (env.DB_SSL || (env.NODE_ENV === 'production' ? 'true' : 'false')).toLowerCase();
  if (!['true', 'false'].includes(sslValue)) {
    throw new Error('DB_SSL must be true or false');
  }
  if (env.NODE_ENV === 'production' && sslValue !== 'true') {
    throw new Error('DB_SSL must be true in production');
  }
  if (env.NODE_ENV === 'production' && hasConnectionString) {
    let sslMode;
    try {
      sslMode = new URL(env.DATABASE_URL).searchParams.get('sslmode')?.toLowerCase();
    } catch {
      throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL');
    }
    if (sslMode === 'disable' || sslMode === 'no-verify') {
      throw new Error('DATABASE_URL must not disable TLS or certificate verification in production');
    }
  }

  const port = positiveInteger(env.DB_PORT, 'DB_PORT', 5432);
  const max = positiveInteger(env.DB_POOL_MAX, 'DB_POOL_MAX', 10);
  const connectionTimeoutMillis = positiveInteger(
    env.DB_CONNECTION_TIMEOUT,
    'DB_CONNECTION_TIMEOUT',
    10000
  );

  return {
    connectionString: env.DATABASE_URL,
    host: hasConnectionString ? undefined : env.DB_HOST,
    port: hasConnectionString ? undefined : port,
    database: hasConnectionString ? undefined : env.DB_NAME,
    user: hasConnectionString ? undefined : env.DB_USER,
    password: hasConnectionString ? undefined : env.DB_PASSWORD,
    ssl: sslValue === 'true' ? { rejectUnauthorized: true } : false,
    max,
    connectionTimeoutMillis,
    idleTimeoutMillis: 30000
  };
}

export function getAuthConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  const accessSecret = env.JWT_ACCESS_SECRET || '';
  const refreshSecret = env.JWT_REFRESH_SECRET || '';
  const rateLimitSecret = env.RATE_LIMIT_SECRET || '';
  for (const [name, value] of [
    ['JWT_ACCESS_SECRET', accessSecret],
    ['JWT_REFRESH_SECRET', refreshSecret],
    ['RATE_LIMIT_SECRET', rateLimitSecret]
  ]) {
    if (Buffer.byteLength(value, 'utf8') < 32) {
      throw new Error(`${name} must contain at least 32 bytes`);
    }
  }
  if (accessSecret === refreshSecret
      || accessSecret === rateLimitSecret
      || refreshSecret === rateLimitSecret) {
    throw new Error('Authentication and rate-limit secrets must be distinct');
  }

  const issuer = env.JWT_ISSUER || 'sahayi-api';
  const audience = env.JWT_AUDIENCE || 'sahayi-clients';
  const verificationExpiryMinutes = positiveInteger(
    env.EMAIL_VERIFICATION_EXPIRY_MINUTES,
    'EMAIL_VERIFICATION_EXPIRY_MINUTES',
    60
  );
  const passwordResetExpiryMinutes = positiveInteger(
    env.PASSWORD_RESET_EXPIRY_MINUTES,
    'PASSWORD_RESET_EXPIRY_MINUTES',
    20
  );
  const brevoApiKey = env.BREVO_API_KEY || '';
  const brevoSenderEmail = env.BREVO_SENDER_EMAIL || '';
  const brevoSenderName = env.BREVO_SENDER_NAME || '';
  const appPublicUrl = env.APP_PUBLIC_URL || '';
  if (nodeEnv === 'production') {
    for (const [name, value] of [
      ['BREVO_API_KEY', brevoApiKey],
      ['BREVO_SENDER_EMAIL', brevoSenderEmail],
      ['APP_PUBLIC_URL', appPublicUrl]
    ]) {
      if (!value) throw new Error(`Missing required environment variable: ${name}`);
    }
    let publicUrl;
    try {
      publicUrl = new URL(appPublicUrl);
    } catch {
      throw new Error('APP_PUBLIC_URL must be a valid HTTPS URL in production');
    }
    if (publicUrl.protocol !== 'https:' || publicUrl.username || publicUrl.password
        || publicUrl.search || publicUrl.hash) {
      throw new Error('APP_PUBLIC_URL must be a valid HTTPS URL in production');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(brevoSenderEmail)) {
      throw new Error('BREVO_SENDER_EMAIL must be a valid email address');
    }
  }

  return {
    accessSecret,
    refreshSecret,
    rateLimitSecret,
    accessExpiry: tokenExpiry(env.JWT_ACCESS_EXPIRY, 'JWT_ACCESS_EXPIRY', '15m'),
    refreshExpiry: tokenExpiry(env.JWT_REFRESH_EXPIRY, 'JWT_REFRESH_EXPIRY', '7d'),
    issuer,
    audience,
    verificationExpiryMinutes,
    passwordResetExpiryMinutes,
    brevoApiKey,
    brevoSenderEmail,
    brevoSenderName,
    appPublicUrl,
    nodeEnv
  };
}

function splitOrigins(value) {
  return (value || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function getConfig(env = process.env) {
  if (env.NODE_ENV === 'production') {
    for (const key of requiredInProduction) {
      if (!env[key]) {
        throw new Error(`Missing required environment variable: ${key}`);
      }
    }
  }

  const database = getDatabaseConfig(env);
  const corsOrigins = splitOrigins(env.CORS_ORIGINS);
  if (env.NODE_ENV === 'production' && corsOrigins.length === 0) {
    throw new Error('CORS_ORIGINS must contain production frontend origins');
  }
  const trustProxyHops = env.TRUST_PROXY_HOPS === undefined
    ? (env.NODE_ENV === 'production' ? 1 : 0)
    : Number(env.TRUST_PROXY_HOPS);
  if (!Number.isSafeInteger(trustProxyHops) || trustProxyHops < 0) {
    throw new Error('TRUST_PROXY_HOPS must be a non-negative integer');
  }

  return {
    nodeEnv: env.NODE_ENV || 'development',
    port: Number(env.PORT || 10000),
    appName: env.APP_NAME || 'JobPlatform',
    database,
    corsOrigins,
    trustProxyHops,
    logLevel: env.LOG_LEVEL || 'info'
  };
}
