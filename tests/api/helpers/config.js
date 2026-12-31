'use strict';

const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '..', '.env.test') });

const database = process.env.DB_NAME || '';
if (!/^[a-z0-9_]+_test$/i.test(database)) throw new Error('API tests refuse any database not ending in _test.');
const apiUrl = new URL(process.env.API_URL || '');
if (!['localhost', '127.0.0.1', '::1'].includes(apiUrl.hostname) && !apiUrl.hostname.endsWith('.test')) {
  throw new Error('API tests refuse a non-local API_URL.');
}

module.exports = { apiUrl, database };
