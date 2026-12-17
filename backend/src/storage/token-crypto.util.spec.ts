import {
  decryptToken,
  encryptToken,
  isEncryptedToken,
  TokenEncryptionError,
} from './token-crypto.util';

const SECRET = 'unit_test_encryption_key_32_bytes_ok';

describe('token-crypto', () => {
  it('round-trips a token through encrypt/decrypt', () => {
    const plaintext = '1//0gFakeRefreshToken-value+with/specials==';
    const encrypted = encryptToken(plaintext, SECRET);
    expect(encrypted).not.toContain(plaintext);
    expect(isEncryptedToken(encrypted)).toBe(true);
    expect(decryptToken(encrypted, SECRET)).toBe(plaintext);
  });

  it('uses a fresh IV per encryption (ciphertexts differ)', () => {
    const a = encryptToken('same-value', SECRET);
    const b = encryptToken('same-value', SECRET);
    expect(a).not.toBe(b);
    expect(decryptToken(a, SECRET)).toBe(decryptToken(b, SECRET));
  });

  it('fails closed on tampered ciphertext', () => {
    const encrypted = encryptToken('sensitive', SECRET);
    const parts = encrypted.split(':');
    const data = Buffer.from(parts[3], 'base64url');
    data[0] ^= 0xff;
    parts[3] = data.toString('base64url');
    expect(() => decryptToken(parts.join(':'), SECRET)).toThrow(TokenEncryptionError);
  });

  it('fails closed when decrypted with a different key', () => {
    const encrypted = encryptToken('sensitive', SECRET);
    expect(() => decryptToken(encrypted, 'another_key_entirely_32_bytes')).toThrow(
      TokenEncryptionError,
    );
  });

  it('rejects malformed payloads', () => {
    expect(() => decryptToken('not-encrypted', SECRET)).toThrow(TokenEncryptionError);
    expect(() => decryptToken('v2:a:b:c', SECRET)).toThrow(TokenEncryptionError);
    expect(() => decryptToken('v1:short:tag:data', SECRET)).toThrow(TokenEncryptionError);
  });

  it('requires a configured secret', () => {
    expect(() => encryptToken('x', undefined)).toThrow(TokenEncryptionError);
    expect(() => encryptToken('x', '')).toThrow(TokenEncryptionError);
    expect(() => decryptToken('v1:a:b:c', undefined)).toThrow(TokenEncryptionError);
  });

  it('recognizes encrypted payloads', () => {
    expect(isEncryptedToken(encryptToken('x', SECRET))).toBe(true);
    expect(isEncryptedToken('plain-access-token')).toBe(false);
    expect(isEncryptedToken('v1:only-three-parts')).toBe(false);
  });
});
