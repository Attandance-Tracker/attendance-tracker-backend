'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');

for (const role of ['admin', 'teacher', 'student']) test(`auth: seeded ${role} can log in`, async () => {
  const session = await login(role);
  assert.ok(session.token);
  assert.equal(session.user?.role, role);
});

test('auth: wrong password and unknown user use the same rejection status', async () => {
  const password = process.env.TEST_ADMIN_PASSWORD;
  const first = await api('POST', '/auth/login', { body: { username: process.env.TEST_ADMIN_USERNAME, password: `${password}-wrong` } });
  const second = await api('POST', '/auth/login', { body: { username: 'TEST_NO_SUCH_USER', password } });
  assert.equal(first.status, 401);
  assert.equal(second.status, 401);
  assert.equal(first.body?.error?.message, second.body?.error?.message);
});

test('auth: expired bearer token is rejected', async () => {
  const admin = await login('admin');
  const expired = jwt.sign({}, process.env.JWT_SECRET, {
    subject: String(admin.user.id), expiresIn: -1,
    issuer: 'attendance-tracker-api', audience: 'attendance-tracker-client'
  });
  assert.equal((await api('GET', '/auth/me', { token: expired })).status, 401);
});

test('auth: /me returns the authenticated admin; logout revokes a separately issued token', async () => {
  const admin = await login('admin');
  const me = await api('GET', '/auth/me', { token: admin.token });
  assert.equal(me.status, 200);
  const fresh = await api('POST', '/auth/login', { body: { username: process.env.TEST_ADMIN_USERNAME, password: process.env.TEST_ADMIN_PASSWORD } });
  const token = fresh.body?.token;
  assert.ok(token);
  const refreshToken = fresh.body?.refresh_token;
  assert.equal((await api('POST', '/auth/logout', { token, body: { refresh_token: refreshToken } })).status, 204);
  assert.equal((await api('GET', '/auth/me', { token })).status, 401);
  assert.equal((await api('POST', '/auth/refresh', { body: { refresh_token: refreshToken } })).status, 401);
});

test('auth: recovery endpoints report their current implementation status', async () => {
  const forgot = await api('POST', '/auth/forgot-password', { body: { email: process.env.TEST_ADMIN_EMAIL } });
  const reset = await api('POST', '/auth/reset-password', { body: { access_token: 'TEST_invalid_reset_token_123', new_password: 'TEST_password_new_123' } });
  assert.equal(forgot.status, 503);
  assert.equal(reset.status, 503);
});

test('auth: profile changes persist and password changes revoke all prior tokens', async () => {
  const admin = await login('admin');
  const created = await api('POST', '/users', {
    token: admin.token,
    body: {
      full_name: 'TEST_Password lifecycle',
      email: `test-password-lifecycle-${Date.now()}@example.invalid`,
      password: 'TEST_admin_password_123',
      role: 'teacher'
    }
  });
  assert.equal(created.status, 201, JSON.stringify(created.envelope));
  const username = created.body.username;
  const firstLogin = await api('POST', '/auth/login', { body: { username, password: 'TEST_admin_password_123' } });
  const firstToken = firstLogin.body.token;
  const updated = await api('PATCH', '/auth/me', {
    token: firstToken, body: { full_name: 'TEST_Admin profile updated', phone: 'TEST-555', language: 'en' }
  });
  assert.equal(updated.status, 200, JSON.stringify(updated.envelope));
  assert.equal(updated.body.user.full_name, 'TEST_Admin profile updated');
  const avatarBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l1sAAAAASUVORK5CYII=', 'base64');
  const uploadedAvatar = await api('PUT', '/auth/me/avatar', {
    token: firstToken, headers: { 'Content-Type': 'image/png' }, raw: avatarBytes
  });
  assert.equal(uploadedAvatar.status, 204, JSON.stringify(uploadedAvatar.envelope));
  const fakeImage = await api('PUT', '/auth/me/avatar', {
    token: firstToken, headers: { 'Content-Type': 'image/png' }, raw: Buffer.from('TEST_not_an_image')
  });
  assert.equal(fakeImage.status, 400);
  const profileWithAvatar = await api('GET', '/auth/me', { token: firstToken });
  assert.equal(profileWithAvatar.body.user.avatar_url, '/auth/me/avatar');
  assert.equal(Object.hasOwn(profileWithAvatar.body.user, 'avatar_path'), false);
  const avatarRead = await api('GET', '/auth/me/avatar', { token: firstToken });
  assert.equal(avatarRead.status, 200);
  assert.equal(avatarRead.headers.get('content-type'), 'image/png');
  const changed = await api('PUT', '/auth/me/password', {
    token: firstToken,
    body: { current_password: 'TEST_admin_password_123', new_password: 'TEST_admin_password_changed_123' }
  });
  assert.equal(changed.status, 200, JSON.stringify(changed.envelope));
  assert.equal((await api('GET', '/auth/me', { token: firstToken })).status, 401);
  const nextLogin = await api('POST', '/auth/login', { body: { username, password: 'TEST_admin_password_changed_123' } });
  assert.equal(nextLogin.status, 200);
  assert.equal((await api('POST', '/auth/login', { body: { username, password: 'TEST_admin_password_123' } })).status, 401);
  const restored = await api('PUT', '/auth/me/password', {
    token: nextLogin.body.token,
    body: { current_password: 'TEST_admin_password_changed_123', new_password: 'TEST_admin_password_123' }
  });
  assert.equal(restored.status, 200, JSON.stringify(restored.envelope));
  const finalLogin = await api('POST', '/auth/login', { body: { username, password: 'TEST_admin_password_123' } });
  const avatarDeleted = await api('DELETE', '/auth/me/avatar', { token: finalLogin.body.token });
  assert.equal(avatarDeleted.status, 204);
  assert.equal((await api('GET', '/auth/me/avatar', { token: finalLogin.body.token })).status, 404);
});

test('auth: refresh rotates its token and rejects reuse of the prior token', async () => {
  const loginResponse = await api('POST', '/auth/login', {
    body: { username: process.env.TEST_TEACHER_USERNAME, password: process.env.TEST_TEACHER_PASSWORD }
  });
  assert.equal(loginResponse.status, 200);
  const originalRefreshToken = loginResponse.body.refresh_token;
  assert.ok(originalRefreshToken);
  const rotated = await api('POST', '/auth/refresh', { body: { refresh_token: originalRefreshToken } });
  assert.equal(rotated.status, 200, JSON.stringify(rotated.envelope));
  assert.ok(rotated.body.token);
  assert.ok(rotated.body.refresh_token);
  assert.notEqual(rotated.body.refresh_token, originalRefreshToken);
  assert.equal((await api('POST', '/auth/refresh', { body: { refresh_token: originalRefreshToken } })).status, 401);
  assert.equal((await api('GET', '/auth/me', { token: rotated.body.token })).status, 200);
});
