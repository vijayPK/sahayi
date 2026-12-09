import { Router } from 'express';
import { createAuthMiddleware } from '../auth/middleware.js';

export function createNotificationsRouter({ service, repository, config }) {
  const router = Router();
  const authenticate = createAuthMiddleware({ repository, config });

  router.post('/devices/register',
    authenticate,
    async (req, res) => res.status(201).json(
      await service.registerDevice(req.auth.userId, req.body)
    ));

  router.get('/devices',
    authenticate,
    async (req, res) => res.json(
      await service.listDevices(req.auth.userId, req.query)
    ));

  router.delete('/devices/:deviceId',
    authenticate,
    async (req, res) => res.json(
      await service.deactivateDevice(req.auth.userId, req.params.deviceId)
    ));

  router.get('/notifications',
    authenticate,
    async (req, res) => res.json(
      await service.listNotifications(req.auth.userId, req.query)
    ));

  router.get('/notifications/unread-count',
    authenticate,
    async (req, res) => res.json(
      await service.unreadCount(req.auth.userId)
    ));

  router.patch('/notifications/read-all',
    authenticate,
    async (req, res) => res.json(
      await service.markAllRead(req.auth.userId)
    ));

  router.patch('/notifications/:notificationId/read',
    authenticate,
    async (req, res) => res.json(
      await service.markNotificationRead(req.auth.userId, req.params.notificationId)
    ));

  return router;
}
