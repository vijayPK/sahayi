import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes
} from 'node:crypto';

function getEncryptionKey(encodedKey) {
  if (!encodedKey) throw new Error('DEVICE_TOKEN_ENCRYPTION_KEY is required for device-token storage');
  const key = Buffer.from(encodedKey, 'base64');
  if (key.length !== 32) throw new Error('DEVICE_TOKEN_ENCRYPTION_KEY must decode to 32 bytes');
  return key;
}

export function createDeviceTokenCrypto(encodedKey) {
  const encryptionKey = getEncryptionKey(encodedKey);
  const hashKey = createHmac('sha256', encryptionKey)
    .update('sahayi-device-token-hash-v1')
    .digest();

  return {
    hash(token) {
      return createHmac('sha256', hashKey).update(token).digest('hex');
    },
    encrypt(token) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
      const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
      return `v1.${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${ciphertext.toString('base64url')}`;
    },
    decrypt(envelope) {
      const [version, encodedIv, encodedTag, encodedCiphertext, extra] = envelope.split('.');
      if (version !== 'v1' || !encodedIv || !encodedTag || !encodedCiphertext || extra) {
        throw new Error('Stored device token has an unsupported encryption envelope');
      }
      const decipher = createDecipheriv(
        'aes-256-gcm',
        encryptionKey,
        Buffer.from(encodedIv, 'base64url')
      );
      decipher.setAuthTag(Buffer.from(encodedTag, 'base64url'));
      return Buffer.concat([
        decipher.update(Buffer.from(encodedCiphertext, 'base64url')),
        decipher.final()
      ]).toString('utf8');
    }
  };
}
