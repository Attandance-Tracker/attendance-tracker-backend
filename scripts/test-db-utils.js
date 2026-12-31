'use strict';

const { Pool } = require('pg');
const fs = require('node:fs/promises');
const path = require('node:path');

function assertTestDatabase() {
  const database = process.env.DB_NAME || '';
  if (!database.endsWith('_test') || !/^[a-z0-9_]+$/i.test(database)) {
    throw new Error('Refusing test database access: DB_NAME must be a safe name ending in _test.');
  }
}

function createTestPool() {
  assertTestDatabase();
  return new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : false
  });
}

async function cleanupTestRows(pool) {
  assertTestDatabase();
  const client = await pool.connect();
  try {
    const avatars = await client.query("SELECT avatar_path FROM users WHERE left(username,5)='TEST_' AND avatar_path IS NOT NULL");
    const uploadDir = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'private_uploads'));
    for (const row of avatars.rows) {
      if (path.basename(row.avatar_path) === row.avatar_path) {
        await fs.unlink(path.join(uploadDir, row.avatar_path)).catch((error) => {
          if (error.code !== 'ENOENT') throw error;
        });
      }
    }
    await client.query('BEGIN');
    await client.query("DELETE FROM face_challenges WHERE user_id IN (SELECT id FROM users WHERE left(username,5)='TEST_') OR session_id IN (SELECT s.id FROM attendance_sessions s JOIN classes c ON c.id=s.class_id WHERE left(c.name,5)='TEST_')");
    await client.query("DELETE FROM attendance WHERE student_id IN (SELECT id FROM students WHERE left(student_id,5)='TEST_') OR session_id IN (SELECT s.id FROM attendance_sessions s JOIN classes c ON c.id=s.class_id WHERE left(c.name,5)='TEST_')");
    await client.query("DELETE FROM session_codes WHERE session_id IN (SELECT s.id FROM attendance_sessions s JOIN classes c ON c.id=s.class_id WHERE left(c.name,5)='TEST_')");
    await client.query("DELETE FROM leave_requests WHERE student_id IN (SELECT id FROM students WHERE left(student_id,5)='TEST_')");
    await client.query("DELETE FROM face_credentials WHERE student_id IN (SELECT id FROM students WHERE left(student_id,5)='TEST_')");
    await client.query("DELETE FROM notifications WHERE user_id IN (SELECT id FROM users WHERE left(username,5)='TEST_')");
    await client.query("DELETE FROM checkin_attempts WHERE user_id IN (SELECT id FROM users WHERE left(username,5)='TEST_')");
    await client.query("DELETE FROM audit_logs WHERE actor_id IN (SELECT id FROM users WHERE left(username,5)='TEST_') OR entity_id IN (SELECT id::text FROM classes WHERE left(name,5)='TEST_') OR entity_id IN (SELECT id::text FROM students WHERE left(student_id,5)='TEST_')");
    await client.query("DELETE FROM class_enrollments WHERE class_id IN (SELECT id FROM classes WHERE left(name,5)='TEST_') OR student_id IN (SELECT id FROM students WHERE left(student_id,5)='TEST_')");
    await client.query("DELETE FROM attendance_sessions WHERE class_id IN (SELECT id FROM classes WHERE left(name,5)='TEST_')");
    await client.query("DELETE FROM classes WHERE left(name,5)='TEST_'");
    await client.query("DELETE FROM students WHERE left(student_id,5)='TEST_'");
    await client.query("DELETE FROM school_holidays WHERE left(name,5)='TEST_'");
    await client.query("DELETE FROM revoked_tokens");
    await client.query("DELETE FROM users WHERE left(username,5)='TEST_' OR email LIKE 'test-%@example.invalid'");
    await client.query(`UPDATE school_settings SET school_name='Attendance Tracker', late_after_minutes_default=10,
      min_attendance_rate=75, face_match_threshold=0.45, face_match_margin=0.05, consecutive_absence_alert=3, geofence_enabled=FALSE,
      geofence_lat=NULL, geofence_lng=NULL, geofence_radius_m=NULL, email_notifications_enabled=FALSE,
      logo_data=NULL, updated_at=NOW() WHERE singleton=TRUE`);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { assertTestDatabase, createTestPool, cleanupTestRows };
