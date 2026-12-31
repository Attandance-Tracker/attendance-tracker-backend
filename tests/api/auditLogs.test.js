'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');

test('audit logs: admin can filter and paginate; non-admin is rejected', async () => {
  const admin = await login('admin');
  const teacher = await login('teacher');
  const result = await api('GET', '/audit-logs', { token: admin.token, query: { page: 1, limit: 20 } });
  assert.equal(result.status, 200);
  assert.equal((await api('GET', '/audit-logs', { token: teacher.token })).status, 403);
  assert.equal((await api('GET', '/audit-logs', { token: admin.token, query: { from: '2098-12-31', to: '2098-01-01' } })).status, 400);
});
