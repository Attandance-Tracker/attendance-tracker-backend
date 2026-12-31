'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');

test('consistency: API data endpoints use the documented success/data envelope', async () => {
  const admin = await login('admin');
  const [users, classes, students] = await Promise.all([
    api('GET', '/users', { token: admin.token }), api('GET', '/classes', { token: admin.token }), api('GET', '/students', { token: admin.token })
  ]);
  for (const response of [users, classes, students]) {
    assert.equal(response.status, 200);
    assert.equal(response.envelope?.success, true, `Missing success envelope at ${response.url}`);
    assert.ok(response.envelope?.data, `Missing data envelope at ${response.url}`);
  }
  const unauthorized = await api('GET', '/users');
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.envelope?.success, false);
  assert.equal(typeof unauthorized.envelope?.error?.code, 'string');
  assert.equal(typeof unauthorized.envelope?.error?.message, 'string');
});
