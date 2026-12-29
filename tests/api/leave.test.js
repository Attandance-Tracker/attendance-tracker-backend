'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');
const { seedIds, createClass, createSession } = require('./helpers/data');

test('leave: student creates request; staff approves; student list reflects decision', async () => {
  const student = await login('student');
  const teacher = await login('teacher');
  const { classId } = await seedIds();
  const created = await api('POST', '/leave', { token: student.token, body: {
    class_id: classId, start_date: '2098-02-01', end_date: '2098-02-02', reason: 'TEST approved leave flow'
  } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const leave = created.body?.data || created.body;
  assert.equal(Number(leave.class?.id || leave.class_id), classId, JSON.stringify(leave));
  const approved = await api('PATCH', `/leave/${leave.id}/approve`, { token: teacher.token, body: { review_note: 'TEST accepted' } });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const list = await api('GET', '/leave', { token: student.token, query: { status: 'approved', page: 1, limit: 20 } });
  assert.equal(list.status, 200);
  assert.ok((list.body?.items || list.body?.data?.items || []).some((item) => Number(item.id) === Number(leave.id)));
  assert.equal((await api('DELETE', `/leave/${leave.id}`, { token: student.token })).status, 403);
  const pending = await api('POST', '/leave', { token: student.token, body: {
    start_date: '2098-02-03', end_date: '2098-02-03', reason: 'TEST pending leave delete'
  } });
  assert.equal(pending.status, 201);
  assert.equal((await api('DELETE', `/leave/${(pending.body?.data || pending.body).id}`, { token: student.token })).status, 204);

  const classForAbsence = await createClass();
  const ids = await seedIds();
  assert.equal((await api('POST', '/enrollments', { token: (await login('admin')).token, body: { class_id: classForAbsence.id, student_ids: [ids.studentId] } })).status, 201);
  const session = await createSession(classForAbsence.id);
  const attendanceDate = new Date(session.start_time).toISOString().slice(0, 10);
  const excusedLeave = await api('POST', '/leave', { token: student.token, body: {
    class_id: classForAbsence.id, start_date: attendanceDate, end_date: attendanceDate, reason: 'TEST excused close session'
  } });
  const requestId = (excusedLeave.body?.data || excusedLeave.body).id;
  assert.equal((await api('PATCH', `/leave/${requestId}/approve`, { token: teacher.token, body: { review_note: 'TEST approved' } })).status, 200);
  await api('POST', `/sessions/${session.id}/start`, { token: teacher.token });
  const closed = await api('POST', `/sessions/${session.id}/close`, { token: teacher.token });
  assert.equal(closed.body?.excused, 1);
});
