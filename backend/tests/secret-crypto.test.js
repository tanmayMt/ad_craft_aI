'use strict';

process.env.CREDENTIALS_ENCRYPTION_KEY =
  process.env.CREDENTIALS_ENCRYPTION_KEY ||
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const {
  encryptSecret,
  decryptSecret,
  isEncrypted,
  maskSecret,
} = require('../src/utils/secretCrypto');

describe('AES-256-GCM secret crypto', () => {
  it('round-trips secrets', () => {
    const plain = 'r8_test_token_abcdefghijklmnopqrstuvwxyz';
    const enc = encryptSecret(plain);
    expect(isEncrypted(enc)).toBe(true);
    expect(decryptSecret(enc)).toBe(plain);
  });

  it('masks to last four characters only', () => {
    const plain = 'r8_test_token_abcdefghijklmnopqrstuvwxyz';
    expect(maskSecret(plain)).toBe(`••••${plain.slice(-4)}`);
    expect(maskSecret(encryptSecret(plain))).toBe(`••••${plain.slice(-4)}`);
  });

  it('is idempotent encrypt on already-encrypted values', () => {
    const enc = encryptSecret('fal_sk_example_secret_value_1234');
    expect(encryptSecret(enc)).toBe(enc);
  });

  it('never embeds plaintext in ciphertext blob', () => {
    const plain = 'r8_unique_plaintext_marker_ZZZZ';
    const enc = encryptSecret(plain);
    expect(enc.includes(plain)).toBe(false);
  });
});
