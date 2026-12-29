'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');
const { payload, createClass } = require('./helpers/data');

test('classes: teacher can list only owned TEST_ classes', async () => {
  const teacher = await login('teacher');
  const result = await api('GET', '/classes', { token: teacher.token, query: { search: 'TEST_', page: 1, limit: 20 } });
  assert.equal(result.status, 200);
  assert.ok((payload(result)?.items || []).every((item) => Number(item.teacher_id) === Number(teacher.user.id)));
});

test('classes: create, update and archive a TEST_ class', async () => {
  const item = await createClass();
  const admin = await login('admin');
  const updated = await api('PATCH', `/classes/${item.id}`, { token: admin.token, body: { room: 'TEST_Room_2' } });
  assert.equal(updated.status, 200);
  assert.equal((await api('GET', `/classes/${item.id}`, { token: admin.token })).status, 200);
  assert.equal((await api('DELETE', `/classes/${item.id}`, { token: admin.token })).status, 204);
});

test('classes: roster endpoint returns membership data', async () => {
  const admin = await login('admin');
  const { classId } = await require('./helpers/data').seedIds();
  const response = await api('GET', `/classes/${classId}/students`, { token: admin.token, query: { membership: 'enrolled', limit: 10 } });
  assert.equal(response.status, 200);
  assert.ok(Array.isArray(response.body?.items || response.body?.data?.items));
});
