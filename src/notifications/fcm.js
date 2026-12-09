const appName = 'sahayi-push-notifications';

export function createFcmClient({ config, messagingFactory = createFirebaseMessaging }) {
  let messaging;
  return {
    async sendEach(messages) {
      if (!config.enabled || !config.firebaseConfigured) {
        const error = new Error('FCM is not configured');
        error.code = 'fcm/not-configured';
        throw error;
      }
      if (messages.length > 500) {
        const error = new Error('FCM batches cannot exceed 500 messages');
        error.code = 'fcm/invalid-batch';
        throw error;
      }
      if (!messaging) messaging = await messagingFactory(config);
      return messaging.sendEach(messages);
    }
  };
}

async function createFirebaseMessaging(config) {
  const [
    { applicationDefault, cert, getApps, initializeApp },
    { getMessaging }
  ] = await Promise.all([
    import('firebase-admin/app'),
    import('firebase-admin/messaging')
  ]);
  const existing = getApps().find((app) => app.name === appName);
  const credential = config.useApplicationDefault
    ? applicationDefault()
    : cert({
      projectId: config.projectId,
      clientEmail: config.clientEmail,
      privateKey: config.privateKey
    });
  const app = existing || initializeApp({
    credential,
    projectId: config.projectId
  }, appName);
  return getMessaging(app);
}
