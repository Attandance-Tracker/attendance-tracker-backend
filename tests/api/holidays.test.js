'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');

test('holidays: create, list, update, import and delete TEST_ holiday', async () => {
  const admin = await login('admin');
  const date = '2098-03-01';
  const created = await api('POST', '/settings/holidays', { token: admin.token, body: { date, name: 'TEST_Holiday' } });
  assert.ok([200, 201].includes(created.status), JSON.stringify(created.body));
  assert.equal((await api('GET', '/settings/holidays', { token: admin.token, query: { page: 1, limit: 20 } })).status, 200);
  assert.equal((await api('PUT', `/settings/holidays/${date}`, { token: admin.token, body: { date, name: 'TEST_Holiday_updated' } })).status, 200);
  assert.equal((await api('POST', '/settings/holidays/import', { token: admin.token, body: { rows: [{ date: '2098-03-02', name: 'TEST_Imported_Holiday' }] } })).status, 200);
  assert.equal((await api('DELETE', `/settings/holidays/${date}`, { token: admin.token })).status, 204);
  await api('DELETE', '/settings/holidays/2098-03-02', { token: admin.token });
});
