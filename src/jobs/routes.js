import { Router } from 'express';
import { createAuthMiddleware, requireRoles } from '../auth/middleware.js';

export function createJobsRouter({ service, repository, config }) {
  const router = Router();
  const authenticate = createAuthMiddleware({ repository, config });
  const poster = requireRoles('job_poster');
  const employee = requireRoles('employee');
  const participant = requireRoles('job_poster', 'employee');

  router.get('/categories', async (_req, res) => {
    res.json({ categories: await service.getCategories() });
  });
  router.get('/categories/:categoryId', async (req, res) => {
    res.json({ category: await service.getCategory(req.params.categoryId) });
  });

  router.patch('/users/me/availability',
    authenticate,
    employee,
    async (req, res) => res.json(await service.setEmployeeAvailability(req.auth.userId, req.body || {})));

  router.post('/jobs',
    authenticate,
    poster,
    async (req, res) => res.status(201).json(await service.createJob(req.auth.userId, req.body)));

  router.get('/jobs/my-posted',
    authenticate,
    poster,
    async (req, res) => res.json(await service.listMyPosted(req.auth.userId, req.query)));

  router.get('/jobs/:jobId/history',
    authenticate,
    poster,
    async (req, res) => res.json(await service.getMyJobHistory(
      req.auth.userId,
      req.params.jobId,
      req.query
    )));

  router.get('/jobs/my-accepted',
    authenticate,
    employee,
    async (req, res) => res.json(await service.listMyAccepted(req.auth.userId, req.query)));

  router.get('/jobs/my-accepted/:assignmentId',
    authenticate,
    employee,
    async (req, res) => res.json(await service.getMyAccepted(req.auth.userId, req.params.assignmentId)));

  router.get('/jobs/available',
    authenticate,
    employee,
    async (req, res) => res.json(await service.getAvailableJobs(req.auth.userId, req.query)));

  router.get('/jobs/:jobId/details',
    authenticate,
    async (req, res) => res.json({
      job: await service.getJobDetails(req.auth.userId, req.auth.roles, req.params.jobId)
    }));

  router.get('/jobs/:jobId/occurrences/:occurrenceId/completion-status',
    authenticate,
    participant,
    async (req, res) => res.json(await service.getCompletionStatus(
      req.auth.userId,
      req.auth.roles,
      req.params.jobId,
      req.params.occurrenceId
    )));

  router.post('/jobs/:jobId/occurrences/:occurrenceId/confirm-completion',
    authenticate,
    participant,
    async (req, res) => res.json(await service.confirmCompletion(
      req.auth.userId,
      req.auth.roles,
      req.params.jobId,
      req.params.occurrenceId
    )));

  router.post('/jobs/:jobId/occurrences/:occurrenceId/accept',
    authenticate,
    employee,
    async (req, res) => res.status(201).json(await service.acceptOccurrence(
      req.auth.userId,
      req.params.jobId,
      req.params.occurrenceId
    )));

  router.post('/jobs/:jobId/occurrences/:occurrenceId/withdraw',
    authenticate,
    employee,
    async (req, res) => res.json(await service.withdrawOccurrence(
      req.auth.userId,
      req.params.jobId,
      req.params.occurrenceId,
      req.body || {}
    )));

  router.get('/jobs/:jobId/occurrences/:occurrenceId',
    authenticate,
    async (req, res) => res.json({
      occurrence: await service.getOccurrenceDetails(
        req.auth.userId,
        req.auth.roles,
        req.params.jobId,
        req.params.occurrenceId
      )
    }));

  router.get('/jobs/:jobId/occurrences',
    authenticate,
    async (req, res) => res.json(await service.getJobOccurrences(
      req.auth.userId,
      req.auth.roles,
      req.params.jobId
    )));

  router.get('/jobs/:jobId',
    authenticate,
    poster,
    async (req, res) => res.json({
      job: await service.getMyPostedJob(req.auth.userId, req.params.jobId)
    }));

  router.patch('/jobs/:jobId',
    authenticate,
    poster,
    async (req, res) => res.json(await service.updateMyJob(
      req.auth.userId,
      req.params.jobId,
      req.body || {}
    )));

  router.post('/jobs/:jobId/cancel',
    authenticate,
    poster,
    async (req, res) => res.json(await service.cancelMyJob(req.auth.userId, req.params.jobId)));

  return router;
}
