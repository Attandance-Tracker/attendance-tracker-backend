'use strict';

const crypto = require('node:crypto');

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;

function readKey() {
  const encoded = process.env.FACE_ENCRYPTION_KEY;
  if (!encoded) return null;
  if (!/^[A-Za-z0-9+/]{43}=$/.test(encoded)) {
    throw new Error('FACE_ENCRYPTION_KEY must be a canonical base64 value for exactly 32 bytes.');
  }
  const key = Buffer.from(encoded, 'base64');
  if (key.length !== 32 || key.toString('base64') !== encoded) {
    throw new Error('FACE_ENCRYPTION_KEY must decode to exactly 32 bytes.');
  }
  return key;
}

function validateFaceEncryptionKey() {
  return Boolean(readKey());
}

function encryptJson(value) {
  const key = readKey();
  if (!key) return null;
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}

function decryptJson(payload) {
  const key = readKey();
  if (!key) throw new Error('FACE_ENCRYPTION_KEY is required to read encrypted face data.');
  const bytes = Buffer.isBuffer(payload) ? payload : Buffer.from(payload || []);
  if (bytes.length <= IV_BYTES + TAG_BYTES) throw new Error('Encrypted face data is truncated.');
  const iv = bytes.subarray(0, IV_BYTES);
  const tag = bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ciphertext = bytes.subarray(IV_BYTES + TAG_BYTES);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  return JSON.parse(plaintext);
}

module.exports = { validateFaceEncryptionKey, encryptJson, decryptJson };
