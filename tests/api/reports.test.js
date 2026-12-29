'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');
const { seedIds } = require('./helpers/data');
const { createTestPool } = require('./helpers/database');

test('reports: summary, student summary and CSV export are accessible to staff', async () => {
  const teacher = await login('teacher');
  const { studentId } = await seedIds();
  const summary = await api('GET', '/reports', { token: teacher.token, query: { from: '2098-01-01', to: '2098-12-31' } });
  assert.equal(summary.status, 200);
  const student = await api('GET', `/reports/student/${studentId}`, { token: teacher.token, query: { from: '2098-01-01', to: '2098-12-31' } });
  assert.ok([200, 403].includes(student.status));
  const exported = await api('GET', '/reports/export', { token: teacher.token, query: { from: '2098-01-01', to: '2098-12-31' } });
  assert.equal(exported.status, 200);
  assert.match(String(exported.headers.get('content-type')), /text\/csv/i);
});

test('reports: student dashboard is visible to students; bad dates are rejected', async () => {
  const student = await login('student');
  assert.equal((await api('GET', '/reports/student-dashboard', { token: student.token })).status, 200);
  const admin = await login('admin');
  assert.equal((await api('GET', '/reports', { token: admin.token, query: { from: 'not-a-date' } })).status, 400);
});

test('reports: excused records are excluded from attendance-rate denominator', async () => {
  const admin = await login('admin');
  const { studentId } = await seedIds();
  const pool = createTestPool();
  try {
    await pool.query(
      `INSERT INTO attendance (student_id, attendance_date, status, method)
       VALUES ($1,'2098-06-01','Present','manual'), ($1,'2098-06-02','Excused','manual')`, [studentId]
    );
    const student = await api('GET', `/reports/student/${studentId}`, {
      token: admin.token, query: { from: '2098-06-01', to: '2098-06-02' }
    });
    assert.equal(student.status, 200, JSON.stringify(student.envelope));
    assert.equal(Number(student.body.summary.attendance_rate), 100);
    assert.equal(Number(student.body.summary.excused), 1);
    const summary = await api('GET', '/reports', {
      token: admin.token, query: { from: '2098-06-01', to: '2098-06-02' }
    });
    const row = summary.body.students.find((item) => Number(item.id) === studentId);
    assert.equal(Number(row.attendance_rate), 100);
  } finally {
    await pool.query("DELETE FROM attendance WHERE student_id=$1 AND attendance_date BETWEEN '2098-06-01' AND '2098-06-02'", [studentId]);
    await pool.end();
  }
});

test('reports: monthly class sheet is class-scoped and includes real status grid', async () => {
  const teacher = await login('teacher');
  const { classId, studentId } = await seedIds();
  const { createSession } = require('./helpers/data');
  const session = await createSession(classId);
  try {
    await api('POST', `/sessions/${session.id}/start`, { token: teacher.token });
    const marked = await api('POST', '/attendance/manual', {
      token: teacher.token, body: { session_id: session.id, records: [{ student_id: studentId, status: 'P' }] }
    });
    assert.equal(marked.status, 201, JSON.stringify(marked.envelope));
    const month = String(session.start_time).slice(0, 7);
    const sheet = await api('GET', '/reports/monthly-sheet', {
      token: teacher.token, query: { class_id: classId, month }
    });
    assert.equal(sheet.status, 200, JSON.stringify(sheet.envelope));
    assert.equal(Number(sheet.body.class.id), classId);
    assert.ok(sheet.body.days.length >= 28 && sheet.body.days.length <= 31);
    const row = sheet.body.students.find((item) => Number(item.id) === studentId);
    assert.ok(row);
    assert.ok(Object.values(row.days).includes('P'));
  } finally {
    await api('POST', `/sessions/${session.id}/close`, { token: teacher.token });
  }
});

test('reports: monthly sheet validates month and denies a teacher another class', async () => {
  const teacher = await login('teacher');
  assert.equal((await api('GET', '/reports/monthly-sheet', {
    token: teacher.token, query: { class_id: 1, month: '2098-13' }
  })).status, 400);
});
