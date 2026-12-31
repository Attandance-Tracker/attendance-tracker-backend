'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');
const { seedIds, createSession } = require('./helpers/data');

test('sessions: list, create, start, code, QR, roster and close', async () => {
  const teacher = await login('teacher');
  const { classId } = await seedIds();
  const session = await createSession(classId, { late_after_minutes: 0 });
  assert.ok(session.id);
  assert.equal((await api('GET', `/sessions/${session.id}`, { token: teacher.token })).status, 200);
  assert.equal((await api('PATCH', `/sessions/${session.id}`, { token: teacher.token, body: { late_after_minutes: 0 } })).status, 200);
  assert.equal((await api('POST', `/sessions/${session.id}/start`, { token: teacher.token })).status, 200);
  const code = await api('POST', `/sessions/${session.id}/generate-code`, { token: teacher.token });
  assert.equal(code.status, 200);
  assert.ok(code.body?.code);
  assert.equal((await api('POST', `/sessions/${session.id}/rotate-qr`, { token: teacher.token })).status, 200);
  assert.equal((await api('GET', `/sessions/${session.id}/roster`, { token: teacher.token })).status, 200);
  assert.equal((await api('GET', '/sessions', { token: teacher.token, query: { status: 'open', class_id: classId, page: 1, limit: 10 } })).status, 200);
  const closed = await api('POST', `/sessions/${session.id}/close`, { token: teacher.token });
  assert.equal(closed.status, 200);
  assert.ok(closed.body?.total > 0);
  assert.equal(closed.body?.absent, closed.body?.total);
  const again = await api('POST', `/sessions/${session.id}/close`, { token: teacher.token });
  assert.equal(again.status, 200);
  assert.equal((await api('POST', `/sessions/${session.id}/end`, { token: teacher.token })).status, 200);
});

test('sessions: generated code contains allowed letters and digits', async () => {
  const teacher = await login('teacher');
  const { classId } = await seedIds();
  const session = await createSession(classId);
  try {
    await api('POST', `/sessions/${session.id}/start`, { token: teacher.token });
    const code = await api('POST', `/sessions/${session.id}/generate-code`, { token: teacher.token });
    const normalized = String(code.body?.code || '').replace(/[ -]/g, '').toUpperCase();
    assert.match(normalized, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6,8}$/);
    assert.match(normalized, /[A-Z]/);
    assert.match(normalized, /[2-9]/);
    assert.match(String(code.body.code), /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{3}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{3}$/);
    assert.doesNotMatch(normalized, /[01ILO]/);
  } finally {
    await api('POST', `/sessions/${session.id}/close`, { token: teacher.token });
  }
});

test('sessions: unknown and invalid IDs return not-found and validation errors', async () => {
  const teacher = await login('teacher');
  assert.equal((await api('GET', '/sessions/not-a-number', { token: teacher.token })).status, 400);
  assert.equal((await api('GET', '/sessions/999999999', { token: teacher.token })).status, 404);
});
