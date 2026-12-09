import { AuthError } from './errors.js';

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

export function createBrevoEmailSender(config, fetchImpl = fetch) {
  return async function sendAuthEmail({ to, name, purpose, token, expiresInMinutes }) {
    if (!config.brevoApiKey || !config.brevoSenderEmail || !config.appPublicUrl) {
      throw new AuthError(503, 'email_unavailable', 'Email service is not configured');
    }

    let publicUrl;
    try {
      publicUrl = new URL(config.appPublicUrl);
    } catch {
      throw new AuthError(503, 'email_unavailable', 'Email service is not configured');
    }
    if (!['https:', 'http:'].includes(publicUrl.protocol)
        || publicUrl.username
        || publicUrl.password
        || publicUrl.search
        || publicUrl.hash
        || (config.nodeEnv === 'production' && publicUrl.protocol !== 'https:')) {
      throw new AuthError(503, 'email_unavailable', 'Email service is not configured');
    }

    const path = purpose === 'email_verification' ? '/verify-email' : '/reset-password';
    const actionUrl = new URL(path, publicUrl);
    actionUrl.searchParams.set('token', token);
    const subject = purpose === 'email_verification'
      ? 'Verify your Sahayi email address'
      : 'Reset your Sahayi password';
    const action = purpose === 'email_verification' ? 'verify your email address' : 'reset your password';
    const safeName = escapeHtml(name);
    const safeUrl = escapeHtml(actionUrl.toString());
    const textContent = `Hello ${name},\n\nUse this link to ${action}: ${actionUrl}\n\nThis link expires in ${expiresInMinutes} minutes. If you did not request this, you can ignore this email.`;

    let response;
    try {
      response = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'api-key': config.brevoApiKey,
          'content-type': 'application/json'
        },
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          sender: {
            email: config.brevoSenderEmail,
            name: config.brevoSenderName || 'Sahayi'
          },
          to: [{ email: to, name }],
          subject,
          textContent,
          htmlContent: `<p>Hello ${safeName},</p><p>Use this link to ${action}:</p><p><a href="${safeUrl}">${safeUrl}</a></p><p>This link expires in ${expiresInMinutes} minutes. If you did not request this, you can ignore this email.</p>`
        })
      });
    } catch {
      throw new AuthError(503, 'email_unavailable', 'Email delivery is temporarily unavailable');
    }
    if (!response.ok) {
      throw new AuthError(503, 'email_unavailable', 'Email delivery is temporarily unavailable');
    }
  };
}
