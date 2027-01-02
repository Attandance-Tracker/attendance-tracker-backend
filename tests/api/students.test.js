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
  assert.ok(Array.isArray(list.body?.students));
  assert.equal(Object.hasOwn(list.body || {}, 'items'), false, 'student list should use the students key only');
  assert.ok((list.body?.students || []).some((row) => row.student_id === studentCode));
  assert.equal((await api('GET', `/students/${student.id}`, { token: admin.token })).status, 200);
  const updated = await api('PUT', `/students/${student.id}`, { token: admin.token, body: { full_name: 'TEST_Student Edited' } });
  assert.equal(updated.status, 200);
  const photo = await api('PUT', `/students/${student.id}/photo`, {
    token: admin.token, body: {
      photo_consent: true, photo_base64: displayPhotoBase64()
    }
  });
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

test('students: creating or editing a student account keeps its student profile in sync', async () => {
  const admin = await login('admin');
  const suffix = Date.now();
  const studentCode = `TEST_LINKED_${suffix}`;
  const created = await api('POST', '/users', {
    token: admin.token, body: {
      full_name: 'TEST_Linked Student', email: `test-linked-${suffix}@example.invalid`,
      password: 'TEST_password_1234', role: 'student', student_code: studentCode,
      gender: 'Female', phone: '5550100'
    }
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const account = created.body?.data || created.body;
  assert.ok(account.student_db_id, 'student accounts should link to a student profile row');

  const editedEmail = `test-linked-edited-${suffix}@example.invalid`;
  const edited = await api('PUT', `/users/${account.id}`, {
    token: admin.token, body: {
      full_name: 'TEST_Linked Student Edited', email: editedEmail
    }
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  const readBack = await api('GET', `/students/${account.student_db_id}`, { token: admin.token });
  assert.equal(readBack.status, 200, JSON.stringify(readBack.body));
  const student = readBack.body?.student || readBack.body?.data?.student;
  assert.equal(student.full_name, 'TEST_Linked Student Edited');
  assert.equal(student.email, editedEmail);
  assert.equal(student.gender, 'Female', 'editing account details should preserve the student gender');
  assert.equal(student.phone, '5550100', 'omitting phone should preserve the existing phone');
});

test('students: student list and detail exclude records linked to teacher and admin accounts', async () => {
  const admin = await login('admin');
  const teacher = await login('teacher');
  const suffix = Date.now();
  const staffRows = [
    { userId: Number(admin.user.id), studentCode: `TEST_ADMIN_ROW_${suffix}`, fullName: 'TEST_Admin Row' },
    { userId: Number(teacher.user.id), studentCode: `TEST_TEACHER_ROW_${suffix}`, fullName: 'TEST_Teacher Row' }
  ];
  const inserted = [];
  for (const row of staffRows) {
    const result = await testPool.query(
      'INSERT INTO students (student_id,full_name,user_id) VALUES ($1,$2,$3) RETURNING id',
      [row.studentCode, row.fullName, row.userId]
    );
    inserted.push({ ...row, id: Number(result.rows[0].id) });
  }

  const list = await api('GET', '/students', { token: admin.token, query: { search: `TEST_`, limit: 500 } });
  assert.equal(list.status, 200);
  const rows = list.body?.students || [];
  for (const staff of inserted) {
    assert.equal(rows.some((row) => Number(row.id) === staff.id), false, `${staff.fullName} must not appear as a student`);
    const detail = await api('GET', `/students/${staff.id}`, { token: admin.token });
    assert.equal(detail.status, 404, `${staff.fullName} must not be readable as a student`);
  }
});
