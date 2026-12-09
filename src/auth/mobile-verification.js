import { AuthError, badRequest } from './errors.js';

export function createMobileVerificationService({ verifyProviderProof, authService }) {
  return {
    async verify(userId, providerProof) {
      if (typeof verifyProviderProof !== 'function') {
        throw new AuthError(503, 'mobile_verification_unavailable', 'Mobile verification provider is not configured');
      }
      const result = await verifyProviderProof(providerProof);
      if (!result || result.verified !== true || typeof result.mobileNumber !== 'string') {
        throw badRequest('Mobile verification proof is invalid', 'invalid_mobile_proof');
      }
      await authService.confirmMobileVerification(userId, result.mobileNumber);
    }
  };
}
