'use strict';

const { Pool } = require('pg');
const { database } = require('./config');

function createTestPool() {
  if (!database.endsWith('_test')) throw new Error('Refusing direct test DB access without _test suffix.');
  return new Pool({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432, database,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : false
  });
}

module.exports = { createTestPool };
