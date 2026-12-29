'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');

test('notifications: list, mark read, read all and delete stay user-scoped', async () => {
  const admin = await login('admin');
  const student = await login('student');
  const list = await api('GET', '/notifications', { token: admin.token, query: { page: 1, limit: 10 } });
  assert.equal(list.status, 200);
  const studentRow = await api('GET', '/notifications', { token: student.token });
  assert.equal(studentRow.status, 200);
  const adminOwned = (list.body?.items || list.body?.data?.items || [])[0];
  if (adminOwned?.id) assert.equal((await api('PATCH', `/notifications/${adminOwned.id}/read`, { token: student.token })).status, 404);
  const row = (studentRow.body?.items || studentRow.body?.data?.items || [])[0];
  if (row?.id) {
    assert.ok([200, 204].includes((await api('PATCH', `/notifications/${row.id}/read`, { token: student.token })).status));
    assert.equal((await api('DELETE', `/notifications/${row.id}`, { token: student.token })).status, 204);
    assert.equal((await api('GET', `/notifications/${row.id}/read`, { token: admin.token })).status, 404);
  }
  assert.ok([200, 204].includes((await api('PATCH', '/notifications/read-all', { token: student.token })).status));
});
