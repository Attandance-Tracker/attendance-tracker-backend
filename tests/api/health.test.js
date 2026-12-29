'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { api } = require('./helpers/client');
const { apiUrl } = require('./helpers/config');

test('health: API and PostgreSQL are reachable', async () => {
  const result = await api('GET', '/health');
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body?.status, 'ok');
  assert.equal(result.body?.database, 'connected');
});

test('health: root landing page responds with HTML', async () => {
  const response = await fetch(apiUrl.origin, { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200);
  assert.match(String(response.headers.get('content-type')), /text\/html/i);
});
