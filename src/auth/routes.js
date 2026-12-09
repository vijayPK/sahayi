import { Router } from 'express';
import { createAuthRateLimiter } from './rate-limit.js';
import { createAuthMiddleware } from './middleware.js';

function limiter(database, config, action, limit, windowMs) {
  return createAuthRateLimiter({ database, config, action, limit, windowMs });
}

export function createAuthRouter({ service, repository, database, config }) {
  const router = Router();
  const authenticate = createAuthMiddleware({ repository, config });

  router.post('/auth/register',
    limiter(database, config, 'register', 8, 60 * 60 * 1000),
    async (req, res) => res.status(201).json(await service.register(req.body)));

  router.post('/auth/verify-email',
    limiter(database, config, 'verify-email', 12, 60 * 60 * 1000),
    async (req, res) => res.json(await service.verifyEmail(req.body?.token)));

  router.post('/auth/resend-verification',
    limiter(database, config, 'resend-verification', 4, 60 * 60 * 1000),
    async (req, res) => res.status(202).json(await service.resendVerification(req.body || {})));

  router.post('/auth/login',
    limiter(database, config, 'login', 10, 15 * 60 * 1000),
    async (req, res) => res.json(await service.login(req.body)));

  router.post('/auth/refresh',
    limiter(database, config, 'refresh', 30, 60 * 1000),
    async (req, res) => res.json(await service.refresh(req.body?.refreshToken)));

  router.post('/auth/logout', authenticate, async (req, res) => {
    res.json(await service.logout(req.auth.userId, req.body?.refreshToken));
  });

  router.post('/auth/logout-all', authenticate, async (req, res) => {
    res.json(await service.logoutAll(req.auth.userId));
  });

  router.post('/auth/forgot-password',
    limiter(database, config, 'forgot-password', 4, 60 * 60 * 1000),
    async (req, res) => res.status(202).json(await service.requestPasswordReset(req.body || {})));

  router.post('/auth/reset-password',
    limiter(database, config, 'reset-password', 8, 60 * 60 * 1000),
    async (req, res) => res.json(await service.resetPassword(req.body || {})));

  router.post('/auth/switch-role',
    authenticate,
    limiter(database, config, 'switch-role', 10, 60 * 1000),
    async (req, res) => res.json(await service.switchRole(req.auth.userId, req.body?.activeRole)));

  router.get('/users/me', authenticate, async (req, res) => {
    res.json({ user: await service.getProfile(req.auth.userId) });
  });

  router.patch('/users/me',
    authenticate,
    limiter(database, config, 'profile-update', 10, 10 * 60 * 1000),
    async (req, res) => res.json(await service.updateProfile(req.auth.userId, req.body || {})));

  router.post('/users/me/password',
    authenticate,
    limiter(database, config, 'change-password', 5, 60 * 60 * 1000),
    async (req, res) => res.json(await service.changePassword(req.auth.userId, req.body || {})));

  return router;
}
