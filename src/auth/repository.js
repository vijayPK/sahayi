import { pool, withTransaction } from '../db.js';

const normalizedMobileSql = "regexp_replace(regexp_replace(mobile_number, '[^0-9]', '', 'g'), '^00', '')";

class AuthTransaction {
  constructor(client) {
    this.client = client;
  }

  async findDuplicateIdentity(email, mobileDigits, excludingUserId = null) {
    const { rows } = await this.client.query(
      `SELECT id
       FROM users
       WHERE (lower(email) = $1 OR ${normalizedMobileSql} = $2)
         AND ($3::uuid IS NULL OR id <> $3)
       LIMIT 1`,
      [email, mobileDigits, excludingUserId]
    );
    return rows.length > 0;
  }

  async findRoles(names) {
    const { rows } = await this.client.query(
      'SELECT name FROM roles WHERE name = ANY($1::text[])',
      [names]
    );
    return rows.map(({ name }) => name);
  }

  async getAssignedRoles(userId) {
    const { rows } = await this.client.query(
      `SELECT r.name
       FROM user_roles AS ur
       JOIN roles AS r ON r.id = ur.role_id
       WHERE ur.user_id = $1
       ORDER BY r.name`,
      [userId]
    );
    return rows.map(({ name }) => name);
  }

  async findActiveCategories(slugs) {
    const { rows } = await this.client.query(
      'SELECT slug FROM job_categories WHERE slug = ANY($1::text[]) AND is_active',
      [slugs]
    );
    return rows.map(({ slug }) => slug);
  }

  async createUser({ fullName, email, mobileNumber, passwordHash }) {
    const { rows } = await this.client.query(
      `INSERT INTO users (full_name, email, mobile_number, password_hash)
       VALUES ($1, $2, $3, $4)
       RETURNING id, full_name, email, mobile_number, email_verified,
                 mobile_verified, active, token_version`,
      [fullName, email, mobileNumber, passwordHash]
    );
    return rows[0];
  }

  async assignRoles(userId, names) {
    await this.client.query(
      `INSERT INTO user_roles (user_id, role_id)
       SELECT $1, id FROM roles WHERE name = ANY($2::text[])`,
      [userId, names]
    );
  }

  async createProfile(userId, placeName, activeRole) {
    await this.client.query(
      `INSERT INTO user_profiles (user_id, place_name, active_role)
       VALUES ($1, $2, $3)`,
      [userId, placeName, activeRole]
    );
  }

  async createEmployeeProfile(userId, latitude, longitude) {
    await this.client.query(
      `INSERT INTO employee_profiles (user_id, location)
       VALUES ($1, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography)`,
      [userId, longitude, latitude]
    );
  }

  async assignEmployeeCategories(userId, categorySlugs) {
    await this.client.query(
      `INSERT INTO employee_categories (employee_user_id, category_slug)
       SELECT $1, unnest($2::text[])`,
      [userId, categorySlugs]
    );
  }

  async invalidateTokens(userId, purpose) {
    await this.client.query(
      `UPDATE verification_tokens
       SET consumed_at = COALESCE(consumed_at, NOW())
       WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL`,
      [userId, purpose]
    );
  }

  async insertVerificationToken({ userId, purpose, tokenHash, expiresAt }) {
    await this.client.query(
      `INSERT INTO verification_tokens (user_id, purpose, token_hash, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [userId, purpose, tokenHash, expiresAt]
    );
  }

  async findVerificationToken(tokenHash, purpose) {
    const { rows } = await this.client.query(
      `SELECT vt.id, vt.user_id, vt.expires_at, vt.consumed_at,
              u.email_verified, u.active
       FROM verification_tokens AS vt
       JOIN users AS u ON u.id = vt.user_id
       WHERE vt.token_hash = $1 AND vt.purpose = $2
       FOR UPDATE OF vt, u`,
      [tokenHash, purpose]
    );
    return rows[0] || null;
  }

  async consumeVerificationToken(tokenId) {
    await this.client.query(
      'UPDATE verification_tokens SET consumed_at = NOW() WHERE id = $1',
      [tokenId]
    );
  }

  async markEmailVerified(userId) {
    await this.client.query(
      `UPDATE users
       SET email_verified = TRUE,
           email_verified_at = NOW(),
           updated_at = NOW()
       WHERE id = $1 AND active`,
      [userId]
    );
  }

  async markMobileVerified(userId, mobileNumber) {
    await this.client.query(
      `UPDATE users
       SET mobile_verified = TRUE,
           mobile_verified_at = NOW(),
           updated_at = NOW()
       WHERE id = $1 AND mobile_number = $2 AND active`,
      [userId, mobileNumber]
    );
  }

  async createSession({ id, sessionId, userId, tokenHash, expiresAt }) {
    await this.client.query(
      `INSERT INTO auth_sessions (id, session_id, user_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, sessionId, userId, tokenHash, expiresAt]
    );
  }

  async findSessionForUpdate(tokenHash) {
    const { rows } = await this.client.query(
      `SELECT s.id, s.session_id, s.user_id, s.expires_at, s.revoked_at,
              u.active, u.email_verified, u.token_version
       FROM auth_sessions AS s
       JOIN users AS u ON u.id = s.user_id
       WHERE s.token_hash = $1
       FOR UPDATE OF s, u`,
      [tokenHash]
    );
    return rows[0] || null;
  }

  async revokeSession(sessionId, reason, replacedBySessionId = null) {
    await this.client.query(
      `UPDATE auth_sessions
       SET revoked_at = COALESCE(revoked_at, NOW()),
           revocation_reason = COALESCE(revocation_reason, $2),
           replaced_by_session_id = COALESCE(replaced_by_session_id, $3)
       WHERE id = $1`,
      [sessionId, reason, replacedBySessionId]
    );
  }

  async revokeSessionFamily(userId, sessionId, reason) {
    await this.client.query(
      `UPDATE auth_sessions
       SET revoked_at = COALESCE(revoked_at, NOW()),
           revocation_reason = COALESCE(revocation_reason, $3)
       WHERE user_id = $1 AND session_id = $2`,
      [userId, sessionId, reason]
    );
  }

  async revokeAllSessions(userId, reason) {
    await this.client.query(
      `UPDATE auth_sessions
       SET revoked_at = COALESCE(revoked_at, NOW()),
           revocation_reason = COALESCE(revocation_reason, $2)
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId, reason]
    );
  }

  async incrementTokenVersion(userId) {
    const { rows } = await this.client.query(
      `UPDATE users
       SET token_version = token_version + 1, updated_at = NOW()
       WHERE id = $1
       RETURNING token_version`,
      [userId]
    );
    return rows[0]?.token_version;
  }

  async setActiveRole(userId, roleName) {
    await this.client.query(
      'UPDATE user_profiles SET active_role = $2, updated_at = NOW() WHERE user_id = $1',
      [userId, roleName]
    );
  }

  async findUserByEmail(email) {
    const { rows } = await this.client.query(
      `SELECT id, full_name, email, active
       FROM users
       WHERE lower(email) = $1
       FOR UPDATE`,
      [email]
    );
    return rows[0] || null;
  }

  async findAccountById(userId) {
    const { rows } = await this.client.query(
      `SELECT u.id, u.full_name, u.email, u.mobile_number, u.password_hash,
              u.email_verified, u.mobile_verified, u.active, u.token_version,
              up.active_role
       FROM users AS u
       LEFT JOIN user_profiles AS up ON up.user_id = u.id
       WHERE u.id = $1
       FOR UPDATE OF u`,
      [userId]
    );
    return rows[0] || null;
  }

  async updatePassword(userId, passwordHash) {
    await this.client.query(
      `UPDATE users
       SET password_hash = $2, token_version = token_version + 1, updated_at = NOW()
       WHERE id = $1`,
      [userId, passwordHash]
    );
  }

  async updateCommonProfile({
    userId,
    fullName,
    email,
    mobileNumber,
    emailChanged,
    mobileChanged
  }) {
    await this.client.query(
      `UPDATE users
       SET full_name = COALESCE($2, full_name),
           email = COALESCE($3, email),
           mobile_number = COALESCE($4, mobile_number),
           email_verified = CASE WHEN $5 THEN FALSE ELSE email_verified END,
           email_verified_at = CASE WHEN $5 THEN NULL ELSE email_verified_at END,
           mobile_verified = CASE WHEN $6 THEN FALSE ELSE mobile_verified END,
           mobile_verified_at = CASE WHEN $6 THEN NULL ELSE mobile_verified_at END,
           token_version = token_version + CASE WHEN $5 THEN 1 ELSE 0 END,
           updated_at = NOW()
       WHERE id = $1`,
      [userId, fullName, email, mobileNumber, emailChanged, mobileChanged]
    );
  }

  async updatePlaceName(userId, placeName) {
    await this.client.query(
      'UPDATE user_profiles SET place_name = $2, updated_at = NOW() WHERE user_id = $1',
      [userId, placeName]
    );
  }
}

export function createAuthRepository(database = pool) {
  return {
    transaction(callback) {
      return withTransaction((client) => callback(new AuthTransaction(client)), database);
    },

    async findAccountByIdentifier(email, mobileDigits) {
      const { rows } = await database.query(
        `SELECT id, full_name, email, mobile_number, password_hash,
                email_verified, mobile_verified, active, token_version
         FROM users
         WHERE ($1::text IS NOT NULL AND lower(email) = $1)
            OR ($2::text IS NOT NULL AND ${normalizedMobileSql} = $2)
         LIMIT 1`,
        [email, mobileDigits]
      );
      return rows[0] || null;
    },

    async findUserForAuthentication(userId) {
      const { rows } = await database.query(
        `SELECT u.id, u.active, u.email_verified, u.token_version,
                up.active_role
         FROM users AS u
         LEFT JOIN user_profiles AS up ON up.user_id = u.id
         WHERE u.id = $1`,
        [userId]
      );
      return rows[0] || null;
    },

    async getRoles(userId) {
      const { rows } = await database.query(
        `SELECT r.name
         FROM user_roles AS ur
         JOIN roles AS r ON r.id = ur.role_id
         WHERE ur.user_id = $1
         ORDER BY r.name`,
        [userId]
      );
      return rows.map(({ name }) => name);
    },

    async getSafeProfile(userId) {
      const { rows } = await database.query(
        `SELECT u.id, u.full_name, u.email, u.mobile_number,
                u.email_verified, u.mobile_verified, u.active,
                up.place_name, up.profile_image_path, up.active_role,
                ep.availability_status,
                CASE WHEN ep.location IS NULL THEN NULL
                     ELSE ST_Y(ep.location::geometry) END AS latitude,
                CASE WHEN ep.location IS NULL THEN NULL
                     ELSE ST_X(ep.location::geometry) END AS longitude,
                COALESCE((
                  SELECT array_agg(r.name ORDER BY r.name)
                  FROM user_roles AS ur
                  JOIN roles AS r ON r.id = ur.role_id
                  WHERE ur.user_id = u.id
                ), ARRAY[]::TEXT[]) AS roles,
                COALESCE((
                  SELECT array_agg(ec.category_slug ORDER BY ec.category_slug)
                  FROM employee_categories AS ec
                  WHERE ec.employee_user_id = u.id
                ), ARRAY[]::TEXT[]) AS employee_categories
         FROM users AS u
         LEFT JOIN user_profiles AS up ON up.user_id = u.id
         LEFT JOIN employee_profiles AS ep ON ep.user_id = u.id
         WHERE u.id = $1`,
        [userId]
      );
      return rows[0] || null;
    }
  };
}
