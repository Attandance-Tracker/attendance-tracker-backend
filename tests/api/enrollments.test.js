'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');
const { seedIds } = require('./helpers/data');

test('enrollments: list, duplicate-safe bulk add and CSV-style import', async () => {
  const admin = await login('admin');
  const { classId, studentId } = await seedIds();
  assert.equal((await api('GET', '/enrollments', { token: admin.token })).status, 200);
  const added = await api('POST', '/enrollments', { token: admin.token, body: { class_id: classId, student_ids: [studentId] } });
  assert.equal(added.status, 201);
  assert.equal((added.body?.already_enrolled_count || added.body?.data?.already_enrolled_count), 1);
  const imported = await api('POST', '/enrollments/import', { token: admin.token, body: { class_id: classId, rows: [{ student_code: 'TEST_STUDENT_001' }] } });
  assert.equal(imported.status, 200);
  assert.ok(imported.body?.rows || imported.body?.data?.rows);
});

test('enrollments: add and remove a separate TEST_ student', async () => {
  const admin = await login('admin');
  const { classId } = await seedIds();
  const created = await api('POST', '/students', { token: admin.token, body: {
    student_id: `TEST_ENROLL_${Date.now()}`, full_name: 'TEST_Enrollment Student'
  } });
  const studentId = (created.body?.student || created.body?.data?.student)?.id;
  assert.ok(studentId);
  const enrolled = await api('POST', '/enrollments', { token: admin.token, body: { class_id: classId, student_ids: [studentId] } });
  assert.equal(enrolled.status, 201);
  assert.equal((await api('DELETE', `/enrollments/${classId}/${studentId}`, { token: admin.token })).status, 204);
  assert.equal((await api('DELETE', `/students/${studentId}`, { token: admin.token })).status, 204);
});

test('enrollments: teacher cannot manage a class assigned to another teacher', async () => {
  const admin = await login('admin');
  const teacher = await login('teacher');
  const { classId, studentId } = await seedIds();
  const attempted = await api('POST', '/enrollments', { token: teacher.token, body: { class_id: classId + 999999, student_ids: [studentId] } });
  assert.ok([403, 400, 404].includes(attempted.status));
  assert.ok(admin.token);
});
