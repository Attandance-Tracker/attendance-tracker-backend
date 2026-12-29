'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');

test('settings: admin can read and update settings with readback', async () => {
  const admin = await login('admin');
  const current = await api('GET', '/settings', { token: admin.token });
  assert.equal(current.status, 200);
  const value = current.body?.data || current.body;
  const updated = await api('PUT', '/settings', { token: admin.token, body: {
    school_name: 'TEST_School', late_after_minutes_default: Number(value.late_after_minutes_default ?? 10),
    min_attendance_rate: Number(value.min_attendance_rate ?? 75), face_match_threshold: Number(value.face_match_threshold ?? 0.55),
    consecutive_absence_alert: Number(value.consecutive_absence_alert ?? 3), geofence_enabled: false,
    email_notifications_enabled: false
  } });
  assert.equal(updated.status, 200, JSON.stringify(updated.body));
  const readBack = await api('GET', '/settings', { token: admin.token });
  assert.equal((readBack.body?.school_name || readBack.body?.data?.school_name), 'TEST_School');
});
