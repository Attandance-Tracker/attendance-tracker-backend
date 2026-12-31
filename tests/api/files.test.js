'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');
const { seedIds } = require('./helpers/data');
const { createTestPool } = require('./helpers/database');

test('files: leave attachment accepts allowed image and rejects unsupported content type', async () => {
  const student = await login('student');
  const { classId } = await seedIds();
  const created = await api('POST', '/leave', { token: student.token, body: {
    class_id: classId, start_date: '2098-01-01', end_date: '2098-01-01', reason: 'TEST attachment permission check'
  } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const leave = created.body?.data || created.body;
  assert.ok(leave.id);
  const bad = await api('PUT', `/leave/${leave.id}/attachment`, { token: student.token, headers: { 'Content-Type': 'text/plain' }, raw: Buffer.from('TEST file') });
  assert.equal(bad.status, 400);
  const good = await api('PUT', `/leave/${leave.id}/attachment`, { token: student.token, headers: { 'Content-Type': 'image/png', 'X-File-Name': 'TEST_image.png' }, raw: Buffer.from([0x89, 0x50, 0x4e, 0x47]) });
  assert.equal(good.status, 204, JSON.stringify(good.body));
  const downloaded = await api('GET', `/leave/${leave.id}/attachment`, { token: student.token });
  assert.equal(downloaded.status, 200);
  assert.equal(downloaded.headers.get('content-type'), 'image/png');
  const pool = createTestPool();
  try {
    const stored = await pool.query('SELECT attachment_name, attachment_data FROM leave_requests WHERE id=$1', [leave.id]);
    assert.equal(stored.rows[0].attachment_name, 'TEST_image.png');
    assert.deepEqual(stored.rows[0].attachment_data, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  } finally {
    await pool.end();
  }
});
