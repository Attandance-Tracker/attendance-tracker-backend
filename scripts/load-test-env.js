'use strict';

const path = require('node:path');
const dotenv = require('dotenv');

const root = path.join(__dirname, '..');
const loaded = dotenv.config({ path: path.join(root, '.env') });
if (loaded.error) throw new Error('Create backend/.env and add the TEST_* settings before running API tests.');

const testDatabase = process.env.TEST_DB_NAME || '';
if (!/^[a-z0-9_]+_test$/i.test(testDatabase)) {
  throw new Error('API tests refuse to run unless TEST_DB_NAME ends in _test.');
}

function setFromTest(target, testKey, fallbackKey) {
  const value = process.env[testKey] || (fallbackKey ? process.env[fallbackKey] : '');
  if (value) process.env[target] = value;
  else delete process.env[target];
}

const testPort = Number(process.env.TEST_PORT) || 5002;
if (!Number.isInteger(testPort) || testPort < 1 || testPort > 65535) {
  throw new Error('TEST_PORT must be a valid TCP port.');
}

setFromTest('DB_HOST', 'TEST_DB_HOST', 'DB_HOST');
setFromTest('DB_PORT', 'TEST_DB_PORT', 'DB_PORT');
process.env.DB_NAME = testDatabase;
setFromTest('DB_USER', 'TEST_DB_USER', 'DB_USER');
setFromTest('DB_PASSWORD', 'TEST_DB_PASSWORD', 'DB_PASSWORD');
setFromTest('DB_SSL', 'TEST_DB_SSL', 'DB_SSL');
process.env.PORT = String(testPort);
process.env.API_URL = process.env.TEST_API_URL || `http://127.0.0.1:${testPort}/api`;
process.env.CORS_ORIGINS = process.env.TEST_CORS_ORIGINS
  || 'http://localhost:5500,http://127.0.0.1:5500';
process.env.JWT_SECRET = process.env.TEST_JWT_SECRET || '';
process.env.JWT_EXPIRES_IN = process.env.TEST_JWT_EXPIRES_IN || '1h';
process.env.UPLOAD_DIR = process.env.TEST_UPLOAD_DIR || path.join(root, 'test_uploads');
process.env.KIOSK_EXIT_PIN_HASH = process.env.TEST_KIOSK_EXIT_PIN_HASH || '';
process.env.NODE_ENV = 'test';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error('TEST_JWT_SECRET in backend/.env must be at least 32 characters.');
}

if (process.env.TEST_FACE_ENCRYPTION_KEY) {
  process.env.FACE_ENCRYPTION_KEY = process.env.TEST_FACE_ENCRYPTION_KEY;
} else {
  delete process.env.FACE_ENCRYPTION_KEY;
}

module.exports = { root, testDatabase, testPort };
