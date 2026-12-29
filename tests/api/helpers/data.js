'use strict';

const { api } = require('./client');
const { login } = require('./auth');

function payload(response) { return response.body?.data ?? response.body; }

async function seedIds() {
  const admin = await login('admin');
  const classes = await api('GET', '/classes', { token: admin.token, query: { search: 'TEST_BASE_CLASS', limit: 10 } });
  const students = await api('GET', '/students', { token: admin.token, query: { search: 'TEST_STUDENT_001', limit: 10 } });
  const classRows = payload(classes)?.items || payload(classes)?.classes || [];
  const studentRows = payload(students)?.items || payload(students)?.students || [];
  const baseClass = classRows.find((row) => row.name === 'TEST_BASE_CLASS');
  const student = studentRows.find((row) => row.student_code === 'TEST_STUDENT_001' || row.student_id === 'TEST_STUDENT_001');
  if (!baseClass?.id || !student?.id) throw new Error('Could not read the seeded TEST_ class and student through the API.');
  return { classId: Number(baseClass.id), studentId: Number(student.id) };
}

async function createClass(overrides = {}) {
  const admin = await login('admin');
  const teacher = await login('teacher');
  const result = await api('POST', '/classes', { token: admin.token, body: {
    name: `TEST_CLASS_${Date.now()}`, subject: 'TEST Subject', term: 'TEST Term', teacher_id: Number(teacher.user.id), schedule: { days: [] }, ...overrides
  } });
  if (result.status !== 201) throw new Error(`Could not create TEST_ class (${result.status})`);
  return payload(result);
}

async function createSession(classId, overrides = {}) {
  const teacher = await login('teacher');
  const start = new Date(Date.now() - 60_000);
  const end = new Date(Date.now() + 30 * 60_000);
  const result = await api('POST', '/sessions', { token: teacher.token, body: {
    class_id: Number(classId), start_time: start.toISOString(), end_time: end.toISOString(),
    late_after_minutes: 10, methods_enabled: ['manual', 'code', 'qr', 'face'], require_geofence: false, ...overrides
  } });
  if (result.status !== 201) throw new Error(`Could not create TEST_ session (${result.status})`);
  return payload(result);
}

module.exports = { payload, seedIds, createClass, createSession };
