import { randomUUID } from 'node:crypto';
import { createDeviceTokenCrypto } from './device-token-crypto.js';

const maximumRetryDelayMs = 6 * 60 * 60 * 1000;

const pushCopy = {
  matching_job_published: ['New matching job', 'A job matching your category is available.'],
  job_updated: ['Job updated', 'A job you accepted has been updated.'],
  employee_accepted: ['Employee accepted a job', 'An employee accepted one of your job occurrences.'],
  job_became_full: ['Occurrence is full', 'All positions for an occurrence have been accepted.'],
  employee_withdrew: ['Employee withdrew', 'An employee withdrew from one of your occurrences.'],
  job_cancelled: ['Job cancelled', 'A job you accepted has been cancelled.'],
  completion_confirmed: ['Completion confirmed', 'A participant confirmed completion for an occurrence.'],
  occurrence_completed: ['Occurrence completed', 'All required participants confirmed this occurrence.']
};

function messageCopy(type) {
  return pushCopy[type] || ['Sahayi update', 'Open Sahayi to view an update.'];
}

export function buildPushMessage(delivery, deviceToken) {
  const [title, body] = messageCopy(delivery.notification_type);
  const jobId = delivery.reference_type === 'job' ? delivery.reference_id || '' : '';
  const occurrenceId = delivery.occurrence_id || '';
  return {
    token: deviceToken,
    notification: { title, body },
    data: {
      notificationId: String(delivery.notification_id),
      notificationType: String(delivery.notification_type),
      jobId: String(jobId),
      occurrenceId: String(occurrenceId),
      destination: occurrenceId
        ? `/jobs/${jobId}/occurrences/${occurrenceId}`
        : jobId ? `/jobs/${jobId}` : '/notifications'
    }
  };
}

export function classifyFcmError(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  if ([
    'messaging/registration-token-not-registered',
    'messaging/invalid-registration-token'
  ].includes(code)) {
    return { permanent: true, category: 'invalid_token', deactivateToken: true };
  }
  if ([
    'messaging/invalid-argument',
    'messaging/invalid-recipient'
  ].includes(code)) {
    return { permanent: true, category: 'invalid_payload', deactivateToken: false };
  }
  if ([
    'messaging/unavailable',
    'messaging/server-unavailable',
    'messaging/internal-error',
    'messaging/quota-exceeded',
    'messaging/unknown-error'
  ].includes(code)) {
    return { permanent: false, category: 'provider_unavailable', deactivateToken: false };
  }
  return { permanent: false, category: 'provider_error', deactivateToken: false };
}

function retryAt(attemptCount, baseDelayMs, now) {
  const delay = Math.min(
    baseDelayMs * (2 ** Math.max(0, attemptCount - 1)),
    maximumRetryDelayMs
  );
  return new Date(now.getTime() + delay);
}

export function createNotificationWorker({
  repository,
  fcm,
  config,
  clock = () => new Date(),
  workerId = randomUUID(),
  logger = console
}) {
  const tokenCrypto = config.deviceTokenEncryptionKey
    ? createDeviceTokenCrypto(config.deviceTokenEncryptionKey)
    : null;
  const state = {
    ready: false,
    lastPollAt: null,
    lastErrorCode: null
  };

  if (!config.enabled || !config.firebaseConfigured || !tokenCrypto) {
    throw new Error('Notification worker requires enabled FCM credentials and device-token encryption');
  }

  async function finish(delivery, outcome) {
    return repository.finishDelivery({
      deliveryId: delivery.id,
      workerId,
      ...outcome
    });
  }

  return {
    async processBatch() {
      const deliveries = await repository.claimDeliveries({
        batchSize: config.batchSize,
        maxRetries: config.maxRetries,
        processingLockSeconds: config.processingLockSeconds,
        workerId
      });
      if (deliveries.length === 0) {
        return { claimed: 0, sent: 0, retried: 0, failed: 0, expired: 0 };
      }

      const messages = [];
      const sendable = [];
      let failed = 0;
      for (const delivery of deliveries) {
        try {
          messages.push(buildPushMessage(
            delivery,
            tokenCrypto.decrypt(delivery.encrypted_device_token)
          ));
          sendable.push(delivery);
        } catch {
          if (await finish(delivery, {
            status: 'failed',
            errorCategory: 'invalid_payload'
          })) failed += 1;
        }
      }

      let responses;
      try {
        if (messages.length > 0) {
          const result = await fcm.sendEach(messages);
          responses = result.responses;
          if (!Array.isArray(responses) || responses.length !== sendable.length) {
            throw Object.assign(new Error('FCM returned an invalid response batch'), {
              code: 'messaging/internal-error'
            });
          }
        } else {
          responses = [];
        }
      } catch (error) {
        const classified = classifyFcmError(error);
        const classification = classified.deactivateToken
          ? { permanent: false, category: 'provider_error', deactivateToken: false }
          : classified;
        let retried = 0;
        let expired = 0;
        for (const delivery of sendable) {
          const exhausted = delivery.attempt_count >= config.maxRetries;
          const updated = await finish(delivery, {
            status: classification.permanent ? 'failed' : exhausted ? 'expired' : 'pending',
            errorCategory: exhausted && !classification.permanent
              ? 'retry_limit_exceeded'
              : classification.category,
            retryAt: !classification.permanent && !exhausted
              ? retryAt(delivery.attempt_count, config.retryBaseDelayMs, clock())
              : null,
            deactivateToken: classification.deactivateToken
          });
          if (!updated) continue;
          if (classification.permanent) failed += 1;
          else if (exhausted) expired += 1;
          else retried += 1;
        }
        return { claimed: deliveries.length, sent: 0, retried, failed, expired };
      }

      let sent = 0;
      let retried = 0;
      let expired = 0;
      for (const [index, response] of responses.entries()) {
        const delivery = sendable[index];
        if (response.success) {
          if (await finish(delivery, {
            status: 'sent',
            providerMessageId: response.messageId || null
          })) sent += 1;
          continue;
        }
        const classification = classifyFcmError(response.error);
        const exhausted = delivery.attempt_count >= config.maxRetries;
        const updated = await finish(delivery, {
          status: classification.permanent ? 'failed' : exhausted ? 'expired' : 'pending',
          errorCategory: exhausted && !classification.permanent
            ? 'retry_limit_exceeded'
            : classification.category,
          retryAt: !classification.permanent && !exhausted
            ? retryAt(delivery.attempt_count, config.retryBaseDelayMs, clock())
            : null,
          deactivateToken: classification.deactivateToken
        });
        if (!updated) continue;
        if (classification.permanent) failed += 1;
        else if (exhausted) expired += 1;
        else retried += 1;
      }
      return { claimed: deliveries.length, sent, retried, failed, expired };
    },

    async run({ shouldStop = () => false, pollIntervalMs = config.pollIntervalMs } = {}) {
      logger.info?.({ event: 'notification_worker_started', workerId });
      while (!shouldStop()) {
        try {
          const result = await this.processBatch();
          state.ready = true;
          state.lastPollAt = clock().toISOString();
          state.lastErrorCode = null;
          if (result.claimed > 0) {
            logger.info?.({ event: 'notification_batch_processed', ...result });
          } else {
            await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
          }
        } catch (error) {
          state.ready = false;
          state.lastPollAt = clock().toISOString();
          state.lastErrorCode = typeof error.code === 'string' ? error.code : 'unknown';
          logger.error?.({
            event: 'notification_worker_error',
            code: state.lastErrorCode
          });
          await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
        }
      }
      logger.info?.({ event: 'notification_worker_stopped', workerId });
    },

    health() {
      return {
        status: state.ready ? 'ready' : 'not_ready',
        lastPollAt: state.lastPollAt,
        lastErrorCode: state.lastErrorCode
      };
    }
  };
}
