'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');

function payload(response) { return response.body?.data ?? response.body; }

test('teachers: seeded teacher has a separate profile and can read only their own profile', async () => {
  const teacher = await login('teacher');
  const own = await api('GET', '/teachers/me', { token: teacher.token });
  assert.equal(own.status, 200, JSON.stringify(own.body));
  const ownProfile = payload(own).teacher;
  assert.equal(ownProfile.user_id, teacher.user.id);
  assert.equal(ownProfile.email, process.env.TEST_TEACHER_EMAIL);
  assert.match(ownProfile.teacher_code, /^TCH-\d{6,}$/);
  assert.equal((await api('GET', '/teachers', { token: teacher.token })).status, 403);
});

test('teachers: creating and editing a teacher account creates and synchronizes the teacher row', async () => {
  const admin = await login('admin');
  const suffix = Date.now();
  const email = `test-teacher-${suffix}@example.invalid`;
  const nonStudentCode = `TEST_TEACHER_CODE_${suffix}`;
  const created = await api('POST', '/users', { token: admin.token, body: {
    full_name: 'TEST_New Teacher', email, password: 'TEST_password_1234', role: 'teacher', phone: '5550200', student_code: nonStudentCode
  } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const account = payload(created);
  assert.ok(account.teacher_db_id);
  assert.equal(account.student_db_id, null, 'teacher accounts must not create or link student rows');
  assert.match(account.teacher_code, /^TCH-\d{6,}$/);
  const studentPicker = await api('GET', '/students', { token: admin.token, query: { search: nonStudentCode } });
  assert.equal(studentPicker.status, 200);
  assert.equal(payload(studentPicker).students.length, 0);

  const listed = await api('GET', '/teachers', { token: admin.token, query: { search: email, limit: 10 } });
  assert.equal(listed.status, 200, JSON.stringify(listed.body));
  const teacher = payload(listed).items.find((row) => Number(row.user_id) === Number(account.id));
  assert.ok(teacher);
  assert.equal(teacher.id, account.teacher_db_id);

  const teacherSession = await api('POST', '/auth/login', { body: { username: account.username, password: 'TEST_password_1234' } });
  assert.equal(teacherSession.status, 200, JSON.stringify(teacherSession.body));
  const token = payload(teacherSession).token;
  const ownBeforeEdit = await api('GET', '/teachers/me', { token });
  assert.equal(ownBeforeEdit.status, 200);
  assert.equal(payload(ownBeforeEdit).teacher.id, teacher.id);
  const seededTeacher = await login('teacher');
  assert.equal((await api('GET', `/teachers/${teacher.id}`, { token: seededTeacher.token })).status, 403);

  const editedEmail = `test-teacher-edited-${suffix}@example.invalid`;
  const edited = await api('PUT', `/users/${account.id}`, { token: admin.token, body: {
    full_name: 'TEST_New Teacher Edited', email: editedEmail
  } });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  const readBack = await api('GET', `/teachers/${teacher.id}`, { token: admin.token });
  assert.equal(readBack.status, 200);
  assert.equal(payload(readBack).teacher.full_name, 'TEST_New Teacher Edited');
  assert.equal(payload(readBack).teacher.email, editedEmail);
  assert.equal(payload(readBack).teacher.phone, '5550200');
  const ownAfterEdit = await api('GET', '/teachers/me', { token });
  assert.equal(payload(ownAfterEdit).teacher.email, editedEmail);
});
