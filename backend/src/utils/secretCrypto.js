'use strict';

const crypto = require('crypto');

const PREFIX = 'v1';

/**
 * Resolve AES-256 key from CREDENTIALS_ENCRYPTION_KEY (env only — never in DB).
 * Accepts 64-char hex, base64 32-byte key, or any passphrase (SHA-256 derived).
 */
function getEncryptionKey() {
  const raw = String(process.env.CREDENTIALS_ENCRYPTION_KEY || '').trim();
  if (!raw) {
    // Dev fallback only — production must set CREDENTIALS_ENCRYPTION_KEY
    const fallback = process.env.JWT_SECRET || 'adcraft-dev-credentials-key';
    console.warn(
      '[secrets] CREDENTIALS_ENCRYPTION_KEY is not set; deriving from JWT_SECRET. Set a dedicated 32-byte key in production.'
    );
    return crypto.createHash('sha256').update(`adcraft-cred:${fallback}`).digest();
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  try {
    const b64 = Buffer.from(raw, 'base64');
    if (b64.length === 32) return b64;
  } catch {
    /* fall through */
  }
  return crypto.createHash('sha256').update(raw).digest();
}

function isEncrypted(value) {
  return typeof value === 'string' && value.startsWith(`${PREFIX}:`);
}

/**
 * AES-256-GCM encrypt. Returns opaque string safe to store in DB.
 * Format: v1:<iv_b64>:<tag_b64>:<cipher_b64>
 */
function encryptSecret(plaintext) {
  if (plaintext == null || plaintext === '') return null;
  const text = String(plaintext);
  if (isEncrypted(text)) return text;
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    PREFIX,
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join(':');
}

/**
 * Decrypt DB value. Plaintext legacy values are returned as-is (caller should re-encrypt).
 */
function decryptSecret(stored) {
  if (stored == null || stored === '') return null;
  const text = String(stored);
  if (!isEncrypted(text)) return text;
  const parts = text.split(':');
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error('Invalid encrypted secret format');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const data = Buffer.from(dataB64, 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

/** Mask for API responses — never return full secret. */
function maskSecret(value) {
  if (!value) return null;
  let plain = value;
  try {
    plain = isEncrypted(value) ? decryptSecret(value) : value;
  } catch {
    return '••••';
  }
  const s = String(plain);
  if (s.length <= 4) return '••••';
  return `••••${s.slice(-4)}`;
}

module.exports = {
  encryptSecret,
  decryptSecret,
  isEncrypted,
  maskSecret,
  getEncryptionKey,
};
