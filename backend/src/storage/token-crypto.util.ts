import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';

/**
 * AES-256-GCM encryption for Google OAuth tokens at rest.
 *
 * Format: v1:<iv_b64url>:<tag_b64url>:<ciphertext_b64url>
 * The key is derived from TOKEN_ENCRYPTION_KEY via SHA-256 so any configured
 * secret length works while remaining deterministic across restarts.
 * Authentication tags make tampering or key mismatches fail closed.
 */

const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

export class TokenEncryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TokenEncryptionError';
  }
}

function deriveKey(secret: string): Buffer {
  return createHash('sha256').update(secret, 'utf8').digest();
}

function requireSecret(secret: string | undefined): string {
  if (!secret || secret.length === 0) {
    throw new TokenEncryptionError('TOKEN_ENCRYPTION_KEY is not configured');
  }
  return secret;
}

export function encryptToken(plaintext: string, secret: string | undefined): string {
  const key = deriveKey(requireSecret(secret));
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join(':');
}

export function decryptToken(payload: string, secret: string | undefined): string {
  const key = deriveKey(requireSecret(secret));
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new TokenEncryptionError('Malformed encrypted token');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const data = Buffer.from(dataB64, 'base64url');
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new TokenEncryptionError('Malformed encrypted token');
  }
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    // Wrong key, truncated payload, or tampered ciphertext — all fail closed.
    throw new TokenEncryptionError('Unable to decrypt token');
  }
}

export function isEncryptedToken(payload: string): boolean {
  const parts = payload.split(':');
  return parts.length === 4 && parts[0] === VERSION;
}
