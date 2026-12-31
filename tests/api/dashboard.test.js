'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');

test('dashboard: admin returns real summary and rejects invalid date', async () => {
  const admin = await login('admin');
  const response = await api('GET', '/dashboard', { token: admin.token, query: { date: '2098-01-01' } });
  assert.equal(response.status, 200);
  assert.equal(typeof response.body?.total_students, 'number');
  assert.equal((await api('GET', '/dashboard', { token: admin.token, query: { date: 'not-a-date' } })).status, 400);
});

test('dashboard: teacher receives class-scoped live counts', async () => {
  const teacher = await login('teacher');
  const response = await api('GET', '/dashboard', { token: teacher.token });
  assert.equal(response.status, 200, JSON.stringify(response.envelope));
  assert.equal(typeof response.body.total_classes, 'number');
  assert.equal(typeof response.body.total_students, 'number');
  assert.equal(typeof response.body.sessions_this_week, 'number');
});
