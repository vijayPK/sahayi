import jwt from 'jsonwebtoken';
import { unauthorized, forbidden } from './errors.js';
import { toPublicRoles } from './validation.js';

export function createAuthMiddleware({ repository, config }) {
  return async function authenticate(req, _res, next) {
    const authorization = req.get('authorization') || '';
    const match = /^Bearer ([^\s]+)$/.exec(authorization);
    if (!match) return next(unauthorized());

    let payload;
    try {
      payload = jwt.verify(match[1], config.accessSecret, {
        algorithms: ['HS256'],
        issuer: config.issuer,
        audience: config.audience
      });
    } catch {
      return next(unauthorized('Invalid or expired access token'));
    }
    if (!payload || payload.typ !== 'access' || typeof payload.sub !== 'string'
        || !Number.isInteger(payload.tv)) {
      return next(unauthorized('Invalid or expired access token'));
    }

    const user = await repository.findUserForAuthentication(payload.sub);
    if (!user || !user.active || !user.email_verified
        || user.token_version !== payload.tv) {
      return next(unauthorized('Invalid or expired access token'));
    }
    const roles = await repository.getRoles(user.id);
    req.auth = {
      userId: user.id,
      roles,
      publicRoles: toPublicRoles(roles),
      activeRole: user.active_role
    };
    return next();
  };
}

export function requireRoles(...roles) {
  return function requireRole(req, _res, next) {
    if (!req.auth || !roles.some((role) => req.auth.roles.includes(role))) {
      return next(forbidden('The active account does not have the required role'));
    }
    return next();
  };
}
