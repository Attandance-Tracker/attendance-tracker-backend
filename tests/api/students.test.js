'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { after } = require('node:test');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');
const testPool = require('./helpers/database').createTestPool();

after(() => testPool.end());

function displayPhotoBase64() {
  const frame = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x80, 0x00, 0x80,
    0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), frame, Buffer.from([0xff, 0xd9])]).toString('base64');
}

test('students: admin creates, searches, reads, edits and deletes a TEST_ student', async () => {
  const admin = await login('admin');
  const studentCode = `TEST_STUDENT_${Date.now()}`;
  const created = await api('POST', '/students', {
    token: admin.token, body: {
      student_id: studentCode, full_name: 'TEST_Student New', gender: 'Other', email: `test-student-${Date.now()}@example.invalid`
    }
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const student = created.body?.student || created.body?.data?.student;
  assert.ok(student?.id);
  const list = await api('GET', '/students', { token: admin.token, query: { search: studentCode, page: 1, limit: 10 } });
  assert.equal(list.status, 200);
  assert.ok((list.body?.students || []).some((row) => row.student_id === studentCode));
  assert.equal((await api('GET', `/students/${student.id}`, { token: admin.token })).status, 200);
  const updated = await api('PUT', `/students/${student.id}`, { token: admin.token, body: { full_name: 'TEST_Student Edited' } });
  assert.equal(updated.status, 200);
  const photo = await api('PUT', `/students/${student.id}/photo`, { token: admin.token, body: {
    photo_consent: true, photo_base64: displayPhotoBase64()
  } });
  assert.equal(photo.status, 200, JSON.stringify(photo.body));
  assert.equal((await api('DELETE', `/students/${student.id}`, { token: admin.token })).status, 204);
  const photoAfterDelete = await testPool.query('SELECT 1 FROM student_photos WHERE student_id=$1', [student.id]);
  assert.equal(photoAfterDelete.rowCount, 0, 'deleting a student must cascade-delete the display photo');
});

test('students: invalid IDs are rejected and a student cannot view another student', async () => {
  const admin = await login('admin');
  const student = await login('student');
  assert.equal((await api('GET', '/students/not-an-id', { token: admin.token })).status, 400);
  const own = await require('./helpers/data').seedIds();
  assert.equal((await api('GET', `/students/${own.studentId}`, { token: student.token })).status, 200);
  const others = await api('GET', '/students', { token: admin.token, query: { search: 'TEST_', page: 1, limit: 10 } });
  const other = (others.body?.students || []).find((row) => Number(row.id) !== own.studentId);
  if (other) assert.equal((await api('GET', `/students/${other.id}`, { token: student.token })).status, 403);
});
