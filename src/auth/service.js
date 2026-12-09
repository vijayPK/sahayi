import { randomBytes, randomUUID, createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  AuthError,
  badRequest,
  conflict,
  forbidden,
  unauthorized
} from './errors.js';
import {
  normalizeEmail,
  normalizeMobile,
  toPublicRoles,
  validateLogin,
  validatePassword,
  validateProfileUpdate,
  validateRegistration
} from './validation.js';

const bcryptRounds = 12;
const dummyPasswordHash = bcrypt.hash(randomBytes(32).toString('hex'), bcryptRounds);
const emailPurpose = 'email_verification';
const resetPurpose = 'password_reset';

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function createOneTimeToken() {
  return randomBytes(32).toString('base64url');
}

function profileResponse(profile) {
  if (!profile) throw new Error('Authenticated user profile is missing');
  return {
    id: profile.id,
    fullName: profile.full_name,
    email: profile.email,
    mobileNumber: profile.mobile_number,
    emailVerified: profile.email_verified,
    mobileVerified: profile.mobile_verified,
    active: profile.active,
    placeName: profile.place_name,
    profileImagePath: profile.profile_image_path,
    activeRole: profile.active_role?.toUpperCase() ?? null,
    roles: toPublicRoles(profile.roles || []),
    employeeCategories: profile.employee_categories || [],
    availabilityStatus: profile.availability_status,
    location: profile.latitude === null || profile.latitude === undefined
      ? null
      : { latitude: Number(profile.latitude), longitude: Number(profile.longitude) }
  };
}

function signAccessToken(config, user, roles, activeRole) {
  return jwt.sign({
    typ: 'access',
    tv: user.token_version,
    roles: toPublicRoles(roles),
    activeRole: activeRole?.toUpperCase() ?? null
  }, config.accessSecret, {
    algorithm: 'HS256',
    subject: user.id,
    issuer: config.issuer,
    audience: config.audience,
    expiresIn: config.accessExpiry,
    jwtid: randomUUID()
  });
}

function signRefreshToken(config, user, sessionId, tokenId) {
  return jwt.sign({
    typ: 'refresh',
    tv: user.token_version,
    sid: sessionId
  }, config.refreshSecret, {
    algorithm: 'HS256',
    subject: user.id,
    issuer: config.issuer,
    audience: config.audience,
    expiresIn: config.refreshExpiry,
    jwtid: tokenId
  });
}

function verifiedRefreshPayload(token, config) {
  try {
    const payload = jwt.verify(token, config.refreshSecret, {
      algorithms: ['HS256'],
      issuer: config.issuer,
      audience: config.audience
    });
    if (payload.typ !== 'refresh'
        || typeof payload.sub !== 'string'
        || typeof payload.sid !== 'string'
        || typeof payload.jti !== 'string'
        || !Number.isInteger(payload.tv)
        || !Number.isInteger(payload.exp)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function accessExpirySeconds(accessToken) {
  const payload = jwt.decode(accessToken);
  return Math.max(0, payload.exp - Math.floor(Date.now() / 1000));
}

function handleUniqueConstraint(error) {
  if (error?.code === '23505') {
    throw conflict('An account already uses this email address or mobile number', 'identity_in_use');
  }
  throw error;
}

export function createAuthService({
  repository,
  config,
  emailSender,
  password = bcrypt
}) {
  async function sendOneTimeEmail(user, purpose, token, expiresInMinutes) {
    if (!emailSender) {
      throw new AuthError(503, 'email_unavailable', 'Email service is not configured');
    }
    await emailSender({
      to: user.email,
      name: user.full_name,
      purpose,
      token,
      expiresInMinutes
    });
  }

  async function issueTokens(userId, existingSession = null) {
    const issued = await repository.transaction(async (tx) => {
      const user = await tx.findAccountById(userId);
      if (!user || !user.active || !user.email_verified) {
        throw unauthorized('Account is not available for authentication');
      }
      const roles = await tx.getAssignedRoles(userId);
      const activeRole = user.active_role;
      const accessToken = signAccessToken(config, user, roles, activeRole);
      const tokenId = randomUUID();
      const sessionId = existingSession?.sessionId || randomUUID();
      const refreshToken = signRefreshToken(config, user, sessionId, tokenId);
      const refreshPayload = jwt.decode(refreshToken);
      await tx.createSession({
        id: tokenId,
        sessionId,
        userId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(refreshPayload.exp * 1000)
      });
      if (existingSession) {
        await tx.revokeSession(existingSession.id, 'rotated', tokenId);
      }
      return { user, roles, activeRole, accessToken, refreshToken };
    });

    return {
      accessToken: issued.accessToken,
      refreshToken: issued.refreshToken,
      tokenType: 'Bearer',
      expiresIn: accessExpirySeconds(issued.accessToken),
      user: profileResponse(await repository.getSafeProfile(userId))
    };
  }

  return {
    async register(body) {
      const input = validateRegistration(body);
      const passwordHash = await password.hash(input.password, bcryptRounds);
      const rawToken = createOneTimeToken();
      const expiresAt = new Date(Date.now() + config.verificationExpiryMinutes * 60_000);

      let user;
      try {
        user = await repository.transaction(async (tx) => {
          if (await tx.findDuplicateIdentity(
            input.email,
            input.mobileNumber.replace(/\D/g, '')
          )) {
            throw conflict('An account already uses this email address or mobile number', 'identity_in_use');
          }
          const foundRoles = await tx.findRoles(input.roles);
          if (foundRoles.length !== input.roles.length) {
            throw new Error('Required registration roles are missing from the database');
          }
          const foundCategories = await tx.findActiveCategories(input.categorySlugs);
          if (foundCategories.length !== input.categorySlugs.length) {
            throw badRequest('One or more selected employee categories are unavailable');
          }

          const createdUser = await tx.createUser({
            fullName: input.fullName,
            email: input.email,
            mobileNumber: input.mobileNumber,
            passwordHash
          });
          await tx.assignRoles(createdUser.id, input.roles);
          await tx.createProfile(createdUser.id, input.placeName || null, input.activeRole);
          if (input.roles.includes('employee')) {
            await tx.createEmployeeProfile(
              createdUser.id,
              input.location.latitude,
              input.location.longitude
            );
            await tx.assignEmployeeCategories(createdUser.id, input.categorySlugs);
          }
          await tx.insertVerificationToken({
            userId: createdUser.id,
            purpose: emailPurpose,
            tokenHash: hashToken(rawToken),
            expiresAt
          });
          return createdUser;
        });
      } catch (error) {
        handleUniqueConstraint(error);
      }

      await sendOneTimeEmail(user, emailPurpose, rawToken, config.verificationExpiryMinutes);
      return {
        message: 'Account created. Check your email to verify your address.',
        emailVerificationRequired: true
      };
    },

    async verifyEmail(token) {
      if (typeof token !== 'string' || token.length < 32 || token.length > 256) {
        throw badRequest('A valid verification token is required');
      }
      const outcome = await repository.transaction(async (tx) => {
        const verification = await tx.findVerificationToken(hashToken(token), emailPurpose);
        if (!verification || verification.consumed_at
            || new Date(verification.expires_at) <= new Date()
            || !verification.active) {
          return false;
        }
        await tx.consumeVerificationToken(verification.id);
        await tx.markEmailVerified(verification.user_id);
        return true;
      });
      if (!outcome) throw badRequest('Verification link is invalid or expired', 'invalid_token');
      return { message: 'Email address verified' };
    },

    async resendVerification(body) {
      const email = normalizeEmail(body.email);
      const token = createOneTimeToken();
      const expiresAt = new Date(Date.now() + config.verificationExpiryMinutes * 60_000);
      const user = await repository.transaction(async (tx) => {
        const account = await tx.findUserByEmail(email);
        if (!account || !account.active || account.email_verified) return null;
        await tx.invalidateTokens(account.id, emailPurpose);
        await tx.insertVerificationToken({
          userId: account.id,
          purpose: emailPurpose,
          tokenHash: hashToken(token),
          expiresAt
        });
        return account;
      });
      if (user) {
        await sendOneTimeEmail(user, emailPurpose, token, config.verificationExpiryMinutes);
      }
      return { message: 'If the account needs verification, an email will be sent.' };
    },

    async login(body) {
      const input = validateLogin(body);
      const account = await repository.findAccountByIdentifier(input.email, input.mobileDigits);
      if (!account) {
        await password.compare(input.password, await dummyPasswordHash);
        throw unauthorized('Invalid email/mobile number or password');
      }
      const result = await repository.transaction(async (tx) => {
        const user = await tx.findAccountById(account.id);
        const validPassword = user
          ? await password.compare(input.password, user.password_hash)
          : await password.compare(input.password, await dummyPasswordHash);
        if (!user || !user.active || !validPassword) {
          throw unauthorized('Invalid email/mobile number or password');
        }
        if (!user.email_verified) {
          throw forbidden('Verify your email address before signing in', 'email_not_verified');
        }
        return { user, roles: await tx.getAssignedRoles(user.id) };
      });
      return issueTokens(result.user.id);
    },

    async refresh(refreshToken) {
      if (typeof refreshToken !== 'string' || refreshToken.length > 4096) {
        throw unauthorized('Invalid refresh token');
      }
      const payload = verifiedRefreshPayload(refreshToken, config);
      if (!payload) throw unauthorized('Invalid refresh token');
      const result = await repository.transaction(async (tx) => {
        const session = await tx.findSessionForUpdate(hashToken(refreshToken));
        if (!session) return { invalid: true };
        if (session.revoked_at) {
          await tx.revokeSessionFamily(session.user_id, session.session_id, 'token_reuse');
          return { reused: true };
        }
        if (session.user_id !== payload.sub
            || session.session_id !== payload.sid
            || session.id !== payload.jti) {
          return { invalid: true };
        }
        if (new Date(session.expires_at) <= new Date()) {
          await tx.revokeSession(session.id, 'expired');
          return { invalid: true };
        }
        if (!session.active || !session.email_verified
            || session.token_version !== payload.tv) {
          const reason = !session.active ? 'account_disabled'
            : !session.email_verified ? 'email_changed'
              : 'invalidated';
          await tx.revokeSession(session.id, reason);
          return { invalid: true };
        }
        const user = await tx.findAccountById(session.user_id);
        const roles = await tx.getAssignedRoles(session.user_id);
        const accessToken = signAccessToken(config, user, roles, user.active_role);
        const tokenId = randomUUID();
        const nextToken = signRefreshToken(config, user, session.session_id, tokenId);
        const nextPayload = jwt.decode(nextToken);
        await tx.createSession({
          id: tokenId,
          sessionId: session.session_id,
          userId: user.id,
          tokenHash: hashToken(nextToken),
          expiresAt: new Date(nextPayload.exp * 1000)
        });
        await tx.revokeSession(session.id, 'rotated', tokenId);
        return { userId: user.id, accessToken, refreshToken: nextToken };
      });
      if (result.reused) {
        throw unauthorized('Refresh token reuse detected; sign in again');
      }
      if (result.invalid) throw unauthorized('Invalid or expired refresh token');
      return {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        tokenType: 'Bearer',
        expiresIn: accessExpirySeconds(result.accessToken),
        user: profileResponse(await repository.getSafeProfile(result.userId))
      };
    },

    async logout(userId, refreshToken) {
      if (typeof refreshToken !== 'string') return { message: 'Signed out' };
      const payload = verifiedRefreshPayload(refreshToken, config);
      if (!payload || payload.sub !== userId) return { message: 'Signed out' };
      await repository.transaction(async (tx) => {
        const session = await tx.findSessionForUpdate(hashToken(refreshToken));
        if (session && session.user_id === userId && !session.revoked_at) {
          await tx.revokeSession(session.id, 'logout');
        }
      });
      return { message: 'Signed out' };
    },

    async logoutAll(userId) {
      await repository.transaction(async (tx) => {
        await tx.revokeAllSessions(userId, 'logout_all');
        await tx.incrementTokenVersion(userId);
      });
      return { message: 'All sessions signed out' };
    },

    async switchRole(userId, publicRole) {
      const role = publicRole === 'JOB_POSTER' ? 'job_poster'
        : publicRole === 'EMPLOYEE' ? 'employee'
          : null;
      if (!role) throw badRequest('Select JOB_POSTER or EMPLOYEE');
      const selectedRole = await repository.transaction(async (tx) => {
        const user = await tx.findAccountById(userId);
        if (!user || !user.active) throw unauthorized();
        const roles = await tx.getAssignedRoles(userId);
        if (!roles.includes(role)) throw forbidden('This role is not assigned to the account');
        await tx.setActiveRole(userId, role);
        return { user, roles };
      });
      const accessToken = signAccessToken(config, selectedRole.user, selectedRole.roles, role);
      return {
        accessToken,
        tokenType: 'Bearer',
        expiresIn: accessExpirySeconds(accessToken),
        activeRole: publicRole
      };
    },

    async requestPasswordReset(body) {
      const email = normalizeEmail(body.email);
      const token = createOneTimeToken();
      const expiresAt = new Date(Date.now() + config.passwordResetExpiryMinutes * 60_000);
      const user = await repository.transaction(async (tx) => {
        const account = await tx.findUserByEmail(email);
        if (!account || !account.active) return null;
        const fullAccount = await tx.findAccountById(account.id);
        if (!fullAccount?.email_verified) return null;
        await tx.invalidateTokens(account.id, resetPurpose);
        await tx.insertVerificationToken({
          userId: account.id,
          purpose: resetPurpose,
          tokenHash: hashToken(token),
          expiresAt
        });
        return account;
      });
      if (user) {
        await sendOneTimeEmail(user, resetPurpose, token, config.passwordResetExpiryMinutes);
      }
      return { message: 'If the account exists, password reset instructions will be sent.' };
    },

    async resetPassword(body) {
      const token = body.token;
      if (typeof token !== 'string' || token.length < 32 || token.length > 256) {
        throw badRequest('A valid password reset token is required');
      }
      const newPassword = validatePassword(body.password);
      const passwordHash = await password.hash(newPassword, bcryptRounds);
      const outcome = await repository.transaction(async (tx) => {
        const reset = await tx.findVerificationToken(hashToken(token), resetPurpose);
        if (!reset || reset.consumed_at
            || new Date(reset.expires_at) <= new Date()
            || !reset.active || !reset.email_verified) {
          return false;
        }
        await tx.consumeVerificationToken(reset.id);
        await tx.updatePassword(reset.user_id, passwordHash);
        await tx.revokeAllSessions(reset.user_id, 'password_reset');
        await tx.invalidateTokens(reset.user_id, resetPurpose);
        return true;
      });
      if (!outcome) throw badRequest('Password reset link is invalid or expired', 'invalid_token');
      return { message: 'Password has been reset. Sign in with your new password.' };
    },

    async changePassword(userId, body) {
      if (typeof body.currentPassword !== 'string') {
        throw badRequest('Current password is required');
      }
      const newPassword = validatePassword(body.newPassword);
      await repository.transaction(async (tx) => {
        const user = await tx.findAccountById(userId);
        if (!user || !user.active
            || !(await password.compare(body.currentPassword, user.password_hash))) {
          throw unauthorized('Current password is incorrect');
        }
        const passwordHash = await password.hash(newPassword, bcryptRounds);
        await tx.updatePassword(userId, passwordHash);
        await tx.revokeAllSessions(userId, 'password_reset');
      });
      return { message: 'Password changed. Sign in again on your devices.' };
    },

    async getProfile(userId) {
      return profileResponse(await repository.getSafeProfile(userId));
    },

    async updateProfile(userId, body) {
      const update = validateProfileUpdate(body);
      let emailToken = null;
      let emailUser = null;
      try {
        await repository.transaction(async (tx) => {
          const current = await tx.findAccountById(userId);
          if (!current || !current.active) throw unauthorized();

          const email = update.email ?? current.email;
          const mobileNumber = update.mobileNumber ?? current.mobile_number;
          const emailChanged = email !== current.email;
          const mobileChanged = mobileNumber !== current.mobile_number;
          if ((emailChanged || mobileChanged) && await tx.findDuplicateIdentity(
            email,
            mobileNumber.replace(/\D/g, ''),
            userId
          )) {
            throw conflict('An account already uses this email address or mobile number', 'identity_in_use');
          }

          await tx.updateCommonProfile({
            userId,
            fullName: update.fullName ?? null,
            email: emailChanged ? email : null,
            mobileNumber: mobileChanged ? mobileNumber : null,
            emailChanged,
            mobileChanged
          });
          if (update.placeName !== undefined) {
            await tx.updatePlaceName(userId, update.placeName);
          }
          if (emailChanged) {
            await tx.invalidateTokens(userId, emailPurpose);
            await tx.revokeAllSessions(userId, 'email_changed');
            emailToken = createOneTimeToken();
            await tx.insertVerificationToken({
              userId,
              purpose: emailPurpose,
              tokenHash: hashToken(emailToken),
              expiresAt: new Date(Date.now() + config.verificationExpiryMinutes * 60_000)
            });
            emailUser = {
              id: userId,
              full_name: update.fullName ?? current.full_name,
              email,
              active: true
            };
          }
        });
      } catch (error) {
        handleUniqueConstraint(error);
      }

      if (emailUser) {
        await sendOneTimeEmail(
          emailUser,
          emailPurpose,
          emailToken,
          config.verificationExpiryMinutes
        );
      }
      return {
        user: profileResponse(await repository.getSafeProfile(userId)),
        ...(emailUser ? { emailVerificationRequired: true } : {})
      };
    },

    async confirmMobileVerification(userId, verifiedMobileNumber) {
      const mobileNumber = normalizeMobile(verifiedMobileNumber);
      await repository.transaction(async (tx) => {
        const account = await tx.findAccountById(userId);
        if (!account || account.mobile_number !== mobileNumber) {
          throw badRequest('Verified mobile number does not match the account');
        }
        await tx.markMobileVerified(userId, mobileNumber);
      });
    }
  };
}
