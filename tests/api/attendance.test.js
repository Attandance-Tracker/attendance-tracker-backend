'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { after } = require('node:test');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');
const { seedIds, createSession } = require('./helpers/data');
const testPool = require('./helpers/database').createTestPool();
async function clearCodeAttempts() {
  await testPool.query("DELETE FROM checkin_attempts WHERE action='code' AND user_id=(SELECT id FROM users WHERE username=$1)", [process.env.TEST_STUDENT_USERNAME]);
}
after(() => testPool.end());

test('attendance: manual P/T/U/E marking and history readback', async () => {
  const teacher = await login('teacher');
  const { classId, studentId } = await seedIds();
  const session = await createSession(classId);
  await api('POST', `/sessions/${session.id}/start`, { token: teacher.token });
  const marked = await api('POST', '/attendance/manual', { token: teacher.token, body: { session_id: session.id, records: [
    { student_id: studentId, status: 'P', note: 'TEST_present' },
    { student_id: studentId, status: 'T', note: 'TEST_late' },
    { student_id: studentId, status: 'U', note: 'TEST_absent' },
    { student_id: studentId, status: 'E', note: 'TEST_excused' }
  ] } });
  assert.equal(marked.status, 201, JSON.stringify(marked.body));
  assert.ok(Array.isArray(marked.body?.records));
  assert.deepEqual(marked.body.records.map((row) => row.status), ['Present', 'Late', 'Absent', 'Excused']);
  const history = await api('GET', '/attendance/history', { token: teacher.token, query: { session_id: session.id, limit: 10 } });
  assert.equal(history.status, 200);
  assert.equal((await api('POST', `/sessions/${session.id}/close`, { token: teacher.token })).status, 200);
});

test('attendance: direct admin record creation can be read back', async () => {
  const admin = await login('admin');
  const { studentId } = await seedIds();
  const created = await api('POST', '/attendance', { token: admin.token, body: {
    student_id: studentId, attendance_date: '2098-04-02', status: 'Present'
  } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body?.attendance?.status, 'Present');
  const readBack = await api('GET', '/attendance', { token: admin.token, query: { student_id: studentId, from: '2098-04-02', to: '2098-04-02' } });
  assert.equal(readBack.status, 200);
  assert.ok((readBack.body?.attendance || []).some((row) => Number(row.id) === Number(created.body.attendance.id)));
});

test('attendance: lowercase dashed codes normalize', async () => {
  const teacher = await login('teacher');
  const student = await login('student');
  const { classId } = await seedIds();
  const session = await createSession(classId);
  try {
    await api('POST', `/sessions/${session.id}/start`, { token: teacher.token });
    const generated = await api('POST', `/sessions/${session.id}/generate-code`, { token: teacher.token });
    const code = String(generated.body?.code || '');
    const formatted = code.replace(/-/g, '').replace(/^(.{3})(.*)$/, '$1-$2').toLowerCase();
    const accepted = await api('POST', '/attendance/check-in/code', { token: student.token, body: { code: formatted } });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  } finally {
    await api('POST', `/sessions/${session.id}/close`, { token: teacher.token });
    await clearCodeAttempts();
  }
});

test('attendance: ended sessions cannot generate unusable check-in codes', async () => {
  const teacher = await login('teacher');
  const { classId } = await seedIds();
  const session = await createSession(classId);
  const pool = require('./helpers/database').createTestPool();
  try {
    await api('POST', `/sessions/${session.id}/start`, { token: teacher.token });
    await pool.query(
      'UPDATE attendance_sessions SET end_time=NOW()-INTERVAL \'1 minute\' WHERE id=$1',
      [session.id]
    );
    const generated = await api('POST', `/sessions/${session.id}/generate-code`, { token: teacher.token });
    assert.equal(generated.status, 409, JSON.stringify(generated.body));
    assert.match(generated.body?.error?.message || '', /session has ended/i);
  } finally {
    await api('POST', `/sessions/${session.id}/close`, { token: teacher.token });
    await pool.end();
  }
});

test('attendance: five wrong code attempts lock check-in', async () => {
  const teacher = await login('teacher');
  const student = await login('student');
  const { classId } = await seedIds();
  const another = await createSession(classId);
  try {
    await api('POST', `/sessions/${another.id}/start`, { token: teacher.token });
    for (let index = 0; index < 5; index += 1) {
      const wrong = await api('POST', '/attendance/check-in/code', { token: student.token, body: { session_id: another.id, code: 'AAAAA2' } });
      assert.equal(wrong.status, 401);
    }
    const locked = await testPool.query("SELECT EXTRACT(EPOCH FROM (locked_until-NOW()))::int AS seconds FROM checkin_attempts WHERE action='code' AND user_id=(SELECT id FROM users WHERE username=$1)", [process.env.TEST_STUDENT_USERNAME]);
    assert.ok(locked.rows[0].seconds >= 290 && locked.rows[0].seconds <= 300, `Expected 5 minute lockout, got ${locked.rows[0]?.seconds}s`);
    assert.equal((await api('POST', '/attendance/check-in/code', { token: student.token, body: { session_id: another.id, code: 'AAAAA2' } })).status, 429);
  } finally {
    await api('POST', `/sessions/${another.id}/close`, { token: teacher.token });
    await clearCodeAttempts();
  }
});

test('attendance: geofence accepts an inside location and rejects an outside location', async () => {
  const admin = await login('admin');
  const teacher = await login('teacher');
  const student = await login('student');
  const { classId } = await seedIds();
  const settings = await api('GET', '/settings', { token: admin.token });
  const current = settings.body?.data || settings.body;
  const updated = await api('PUT', '/settings', { token: admin.token, body: {
    school_name: 'TEST_Geofence', late_after_minutes_default: Number(current.late_after_minutes_default),
    min_attendance_rate: Number(current.min_attendance_rate), face_match_threshold: Number(current.face_match_threshold),
    consecutive_absence_alert: Number(current.consecutive_absence_alert), geofence_enabled: true,
    geofence_lat: 0, geofence_lng: 0, geofence_radius_m: 1000, email_notifications_enabled: false
  } });
  assert.equal(updated.status, 200, JSON.stringify(updated.body));
  const session = await createSession(classId, { require_geofence: true });
  try {
    await api('POST', `/sessions/${session.id}/start`, { token: teacher.token });
    const code = await api('POST', `/sessions/${session.id}/generate-code`, { token: teacher.token });
    const inside = await api('POST', '/attendance/check-in/code', { token: student.token, body: { session_id: session.id, code: code.body?.code, latitude: 0.001, longitude: 0.001 } });
    assert.equal(inside.status, 200, JSON.stringify(inside.body));
  } finally {
    await api('POST', `/sessions/${session.id}/close`, { token: teacher.token });
  }
  const outsideSession = await createSession(classId, { require_geofence: true });
  try {
    await api('POST', `/sessions/${outsideSession.id}/start`, { token: teacher.token });
    const code = await api('POST', `/sessions/${outsideSession.id}/generate-code`, { token: teacher.token });
    const outside = await api('POST', '/attendance/check-in/code', { token: student.token, body: { session_id: outsideSession.id, code: code.body?.code, latitude: 40, longitude: 40 } });
    assert.equal(outside.status, 403);
  } finally {
    await api('POST', `/sessions/${outsideSession.id}/close`, { token: teacher.token });
    await clearCodeAttempts();
  }
});

test('attendance: expired and regenerated codes are rejected', async () => {
  const teacher = await login('teacher');
  const student = await login('student');
  const { classId } = await seedIds();
  const session = await createSession(classId);
  const pool = require('./helpers/database').createTestPool();
  try {
    await api('POST', `/sessions/${session.id}/start`, { token: teacher.token });
    const oldCode = await api('POST', `/sessions/${session.id}/generate-code`, { token: teacher.token });
    const newCode = await api('POST', `/sessions/${session.id}/generate-code`, { token: teacher.token });
    assert.equal((await api('POST', '/attendance/check-in/code', { token: student.token, body: { session_id: session.id, code: oldCode.body?.code } })).status, 401);
    await pool.query('UPDATE session_codes SET expires_at=NOW()-INTERVAL \'1 second\' WHERE session_id=$1', [session.id]);
    assert.equal((await api('POST', '/attendance/check-in/code', { token: student.token, body: { session_id: session.id, code: newCode.body?.code } })).status, 401);
  } finally {
    await api('POST', `/sessions/${session.id}/close`, { token: teacher.token });
    await pool.end();
    await clearCodeAttempts();
  }
});

test('attendance: student code check-in rejects invalid code; list is role-scoped', async () => {
  const student = await login('student');
  const rejected = await api('POST', '/attendance/check-in/code', { token: student.token, body: { session_id: 999999999, code: 'AAAAA2' } });
  assert.equal(rejected.status, 401);
  const list = await api('GET', '/attendance', { token: student.token, query: { page: 1, limit: 10 } });
  assert.equal(list.status, 200);
  await clearCodeAttempts();
});

test('attendance: session record edit without reason is rejected', async () => {
  const teacher = await login('teacher');
  const { classId, studentId } = await seedIds();
  const session = await createSession(classId);
  await api('POST', `/sessions/${session.id}/start`, { token: teacher.token });
  const mark = await api('POST', '/attendance/manual', { token: teacher.token, body: { session_id: session.id, records: [{ student_id: studentId, status: 'P' }] } });
  const recordId = mark.body?.records?.[0]?.id;
  assert.ok(recordId);
  assert.equal((await api('PUT', `/attendance/${recordId}`, { token: teacher.token, body: { status: 'T' } })).status, 400);
  assert.equal((await api('PUT', `/attendance/${recordId}`, { token: teacher.token, body: { status: 'T', reason: 'TEST correction' } })).status, 200);
  assert.equal((await api('POST', `/sessions/${session.id}/close`, { token: teacher.token })).status, 200);
});

test('attendance: valid code check-in marks once and duplicate retry is idempotent', async () => {
  const teacher = await login('teacher');
  const student = await login('student');
  const { classId } = await seedIds();
  const session = await createSession(classId);
  try {
    await api('POST', `/sessions/${session.id}/start`, { token: teacher.token });
    const generated = await api('POST', `/sessions/${session.id}/generate-code`, { token: teacher.token });
    const code = generated.body?.code;
    assert.ok(code);
    const checkedIn = await api('POST', '/attendance/check-in/code', { token: student.token, body: { session_id: session.id, code } });
    assert.equal(checkedIn.status, 200, JSON.stringify(checkedIn.body));
    const duplicate = await api('POST', '/attendance/check-in/code', { token: student.token, body: { session_id: session.id, code } });
    assert.equal(duplicate.status, 200);
    assert.equal(duplicate.body?.alreadyCheckedIn, true);
  } finally {
    await api('POST', `/sessions/${session.id}/close`, { token: teacher.token });
    await clearCodeAttempts();
  }
});

test('attendance: student QR ID and rotating session QR both check in', async () => {
  const teacher = await login('teacher');
  const student = await login('student');
  const { classId } = await seedIds();
  const session = await createSession(classId);
  try {
    await api('POST', `/sessions/${session.id}/start`, { token: teacher.token });
    const qr = await api('POST', `/sessions/${session.id}/rotate-qr`, { token: teacher.token });
    assert.equal((await api('POST', '/attendance/check-in/qr', { token: student.token, body: { token: qr.body?.token } })).status, 200);
  } finally {
    await api('POST', `/sessions/${session.id}/close`, { token: teacher.token });
  }
  const second = await createSession(classId);
  try {
    await api('POST', `/sessions/${second.id}/start`, { token: teacher.token });
    const card = await api('GET', '/attendance/student-qr', { token: student.token });
    assert.equal(card.status, 200);
    const scanned = await api('POST', '/attendance/check-in/student-qr', { token: teacher.token, body: { session_id: second.id, token: card.body?.token } });
    assert.equal(scanned.status, 200, JSON.stringify(scanned.body));
  } finally {
    await api('POST', `/sessions/${second.id}/close`, { token: teacher.token });
  }
});
