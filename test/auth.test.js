import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { getAuthConfig } from '../src/config.js';
import { createAuthService } from '../src/auth/service.js';
import { createAuthRateLimiter } from '../src/auth/rate-limit.js';
import { createMobileVerificationService } from '../src/auth/mobile-verification.js';
import { validateRegistration } from '../src/auth/validation.js';
import { AuthError } from '../src/auth/errors.js';

const authConfig = getAuthConfig({
  JWT_ACCESS_SECRET: 'a'.repeat(48),
  JWT_REFRESH_SECRET: 'b'.repeat(48),
  RATE_LIMIT_SECRET: 'c'.repeat(48),
  JWT_ISSUER: 'test-api',
  JWT_AUDIENCE: 'test-client',
  NODE_ENV: 'test'
});

test('authentication config requires distinct high-entropy secrets', () => {
  assert.throws(() => getAuthConfig({
    JWT_ACCESS_SECRET: 'short',
    JWT_REFRESH_SECRET: 'b'.repeat(48),
    RATE_LIMIT_SECRET: 'c'.repeat(48)
  }), /at least 32 bytes/);
  assert.throws(() => getAuthConfig({
    JWT_ACCESS_SECRET: 'a'.repeat(48),
    JWT_REFRESH_SECRET: 'a'.repeat(48),
    RATE_LIMIT_SECRET: 'c'.repeat(48)
  }), /must be distinct/);
});

test('registration rejects administrator assignment and requires employee data', () => {
  assert.throws(() => validateRegistration({
    fullName: 'Test User',
    email: 'user@example.test',
    mobileNumber: '+15551234567',
    password: 'a-secure-password',
    roles: ['ADMINISTRATOR']
  }), /Only JOB_POSTER and EMPLOYEE/);

  assert.throws(() => validateRegistration({
    fullName: 'Test User',
    email: 'user@example.test',
    mobileNumber: '+15551234567',
    password: 'a-secure-password',
    roles: ['EMPLOYEE']
  }), /location is required/);

  const registration = validateRegistration({
    fullName: ' Test User ',
    email: ' USER@example.test ',
    mobileNumber: '0015551234567',
    password: 'a-secure-password',
    roles: ['JOB_POSTER'],
    placeName: 'Town'
  });
  assert.equal(registration.fullName, 'Test User');
  assert.equal(registration.email, 'user@example.test');
  assert.equal(registration.mobileNumber, '+15551234567');
});

function createAuthFixture() {
  const user = {
    id: '00000000-0000-4000-8000-000000000001',
    full_name: 'Test User',
    email: 'user@example.test',
    mobile_number: '+15551234567',
    password_hash: 'hash:a-secure-password',
    email_verified: true,
    mobile_verified: false,
    active: true,
    token_version: 0,
    active_role: 'job_poster'
  };
  const sessions = [];
  const repository = {
    async findAccountByIdentifier(email) {
      return email === user.email ? { id: user.id } : null;
    },
    async getSafeProfile() {
      return {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        mobile_number: user.mobile_number,
        email_verified: user.email_verified,
        mobile_verified: user.mobile_verified,
        active: user.active,
        active_role: user.active_role,
        roles: ['job_poster'],
        employee_categories: []
      };
    },
    async transaction(callback) {
      const tx = {
        async findAccountById(id) {
          return id === user.id ? { ...user } : null;
        },
        async getAssignedRoles() {
          return ['job_poster'];
        },
        async createSession(session) {
          sessions.push({
            ...session,
            session_id: session.sessionId,
            user_id: session.userId,
            expires_at: session.expiresAt,
            active: user.active,
            email_verified: user.email_verified,
            token_version: user.token_version,
            revoked_at: null
          });
        },
        async findSessionForUpdate(tokenHash) {
          return sessions.find((session) => session.tokenHash === tokenHash) || null;
        },
        async revokeSession(id, reason, replacedBySessionId) {
          const session = sessions.find((item) => item.id === id);
          session.revoked_at = new Date();
          session.revocation_reason = reason;
          session.replaced_by_session_id = replacedBySessionId;
        },
        async revokeSessionFamily(userId, sessionId, reason) {
          for (const session of sessions) {
            if (session.user_id === userId && session.session_id === sessionId) {
              session.revoked_at ||= new Date();
              session.revocation_reason ||= reason;
            }
          }
        }
      };
      return callback(tx);
    }
  };
  const service = createAuthService({
    repository,
    config: authConfig,
    emailSender: async () => {},
    password: {
      hash: async (value) => `hash:${value}`,
      compare: async (value, hash) => hash === `hash:${value}`
    }
  });
  return { service, sessions };
}

test('login issues signed tokens and refresh rotation revokes a reused token family', async () => {
  const { service, sessions } = createAuthFixture();
  const login = await service.login({
    identifier: 'USER@example.test',
    password: 'a-secure-password'
  });

  assert.equal(login.tokenType, 'Bearer');
  assert.equal(typeof login.accessToken, 'string');
  assert.equal(typeof login.refreshToken, 'string');
  assert.equal(sessions.length, 1);
  assert.match(sessions[0].tokenHash, /^[a-f0-9]{64}$/);

  const rotated = await service.refresh(login.refreshToken);
  assert.notEqual(rotated.refreshToken, login.refreshToken);
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].revocation_reason, 'rotated');
  assert.equal(sessions[0].replaced_by_session_id, sessions[1].id);

  await assert.rejects(
    service.refresh(login.refreshToken),
    (error) => error instanceof AuthError && error.status === 401
  );
  assert.ok(sessions.every((session) => session.revoked_at));
});

test('refresh tokens are stored by a one-way digest', async () => {
  const { service, sessions } = createAuthFixture();
  const login = await service.login({
    identifier: 'user@example.test',
    password: 'a-secure-password'
  });
  const expectedHash = createHash('sha256').update(login.refreshToken).digest('hex');
  assert.equal(sessions[0].tokenHash, expectedHash);
});

test('rate-limit buckets store keyed digests rather than identifiers', async () => {
  const parameters = [];
  let continued = false;
  const middleware = createAuthRateLimiter({
    database: {
      async query(_sql, values) {
        parameters.push(values);
        return { rows: [{ attempts: 1 }] };
      }
    },
    config: authConfig,
    action: 'login',
    limit: 5,
    windowMs: 60_000
  });
  const response = {
    set() { return this; },
    status() { return this; },
    json() { return this; }
  };
  await middleware({
    ip: '192.0.2.10',
    socket: {},
    body: { identifier: 'person@example.test' }
  }, response, () => {
    continued = true;
  });

  assert.equal(continued, true);
  assert.equal(parameters.length, 2);
  assert.ok(parameters.every(([hash]) => /^[a-f0-9]{64}$/.test(hash)));
  assert.equal(JSON.stringify(parameters).includes('person@example.test'), false);
});

test('mobile verification fails closed until a provider proof verifier is configured', async () => {
  const mobileVerification = createMobileVerificationService({
    authService: {},
    verifyProviderProof: null
  });
  await assert.rejects(
    mobileVerification.verify('user-id', 'untrusted-proof'),
    (error) => error instanceof AuthError && error.status === 503
  );
});
