'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');

test('users: admin lists and creates a TEST_ teacher, then disables the account', async () => {
  const admin = await login('admin');
  const listed = await api('GET', '/users', { token: admin.token, query: { search: 'TEST_', page: 1, limit: 20 } });
  assert.equal(listed.status, 200);
  const email = `test-user-${Date.now()}@example.invalid`;
  const created = await api('POST', '/users', { token: admin.token, body: { full_name: 'TEST_User', email, password: 'TEST_password_1234', role: 'teacher' } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const item = created.body?.data || created.body;
  assert.ok(item.id);
  assert.ok(item.teacher_db_id, 'creating a teacher account should create its teacher profile');
  assert.match(item.teacher_code, /^TCH-\d{6,}$/);
  const edited = await api('PUT', `/users/${item.id}`, { token: admin.token, body: { full_name: 'TEST_User Edited' } });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  const disabled = await api('PATCH', `/users/${item.id}`, { token: admin.token, body: { is_active: false } });
  assert.equal(disabled.status, 200, JSON.stringify(disabled.body));
  const readBack = await api('GET', `/users/${item.id}`, { token: admin.token });
  assert.equal((readBack.body?.data || readBack.body)?.is_active, false);
  const deniedLogin = await api('POST', '/auth/login', { body: { username: email, password: 'TEST_password_1234' } });
  assert.equal(deniedLogin.status, 401);
});

test('users: students cannot list users; duplicate email is rejected', async () => {
  const student = await login('student');
  assert.equal((await api('GET', '/users', { token: student.token })).status, 403);
  const admin = await login('admin');
  const duplicate = await api('POST', '/users', { token: admin.token, body: { full_name: 'TEST_Duplicate', email: process.env.TEST_ADMIN_EMAIL, password: 'TEST_password_1234', role: 'teacher' } });
  assert.equal(duplicate.status, 409, JSON.stringify(duplicate.body));
});

test('users: CSV-style row import returns a row report', async () => {
  const admin = await login('admin');
  const result = await api('POST', '/users/import', { token: admin.token, body: { rows: [
    { full_name: 'TEST_Import Teacher', email: `test-import-${Date.now()}@example.invalid`, password: 'TEST_password_1234', role: 'teacher' },
    { full_name: '', email: 'invalid', password: 'x', role: 'student' }
  ] } });
  assert.equal(result.status, 200);
  assert.ok(result.body?.rows || result.body?.data?.rows);
});
