const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const pool = require('../config/database');
const classService = require('./classService');
const { notifyUsers, notifyClassStudents } = require('./notificationService');
const { writeAudit } = require('./auditService');
const faceMatcher = require('./faceMatcher');

const checkInAlphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const statusFromCode = { P: 'Present', T: 'Late', U: 'Absent', E: 'Excused' };
const codeFromStatus = { Present: 'P', Late: 'T', Absent: 'U', Excused: 'E' };
const allowedMethods = new Set(['manual', 'code', 'qr', 'face']);

function isEnabled(value) {
  return value === true || value === 'true';
}

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function requireSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) fail('JWT_SECRET must be configured with at least 32 characters', 500);
  return secret;
}

function dateOnly(value) {
  return new Date(value).toISOString().slice(0, 10);
}

function makeCheckInCode(length = 6) {
  let code = '';
  do {
    code = Array.from({ length }, () => checkInAlphabet[crypto.randomInt(0, checkInAlphabet.length)]).join('');
  } while (!/[A-Z]/.test(code) || !/[2-9]/.test(code));
  return code;
}

function normalizeCheckInCode(value) {
  const code = String(value ?? '').trim().toUpperCase().replace(/[\s-]/g, '');
  if (!/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6,8}$/.test(code)) return null;
  if (!/[A-Z]/.test(code) || !/[2-9]/.test(code)) return null;
  return code;
}

function formatCheckInCode(code) {
  return `${code.slice(0, 3)}-${code.slice(3)}`;
}

async function sessionAccessible(user, sessionId) {
  const result = await pool.query('SELECT id, class_id FROM attendance_sessions WHERE id = $1', [sessionId]);
  if (!result.rowCount) return null;
  if (user.role === 'student') return null;
  if (!(await classService.canManageClass(user, result.rows[0].class_id))) return null;
  return result.rows[0];
}

let lastAutoAdvanceAt = 0;
let autoAdvancePromise = null;

async function autoAdvanceExpiredSessions() {
  const now = Date.now();
  if (autoAdvancePromise) return autoAdvancePromise;
  if (now - lastAutoAdvanceAt < 5_000) return;
  lastAutoAdvanceAt = now;

  autoAdvancePromise = (async () => {
    const client = await pool.connect();
    const startedToNotify = [];
    try {
      await client.query('BEGIN');
      const expired = await client.query(
        `SELECT id, class_id, start_time, created_by
         FROM attendance_sessions
         WHERE status = 'open' AND end_time <= NOW()
         FOR UPDATE SKIP LOCKED`
      );
      for (const row of expired.rows) {
        const date = dateOnly(row.start_time);
        await client.query(
          `INSERT INTO attendance (student_id, attendance_date, status, session_id, method, note, updated_by)
           SELECT ce.student_id, $2::date,
                  CASE WHEN EXISTS (
                    SELECT 1 FROM leave_requests lr WHERE lr.student_id=ce.student_id
                      AND lr.status='approved' AND lr.start_date <= $2::date AND lr.end_date >= $2::date
                      AND (lr.class_id IS NULL OR lr.class_id=$1)
                  ) THEN 'Excused' ELSE 'Absent' END,
                  $3, 'manual', 'Session ended automatically', $4
           FROM class_enrollments ce WHERE ce.class_id=$1
           ON CONFLICT (session_id, student_id) WHERE session_id IS NOT NULL DO NOTHING`,
          [row.class_id, date, row.id, row.created_by || null]
        );
        await client.query("UPDATE attendance_sessions SET status='closed' WHERE id=$1", [row.id]);
        faceMatcher.clearClassCache(row.class_id);

        const nextScheduled = await client.query(
          `SELECT s.id, c.name AS class_name
           FROM attendance_sessions s
           JOIN classes c ON c.id = s.class_id
           WHERE s.class_id = $1 AND s.status = 'scheduled' AND s.end_time > NOW()
           ORDER BY s.start_time ASC, s.id ASC
           LIMIT 1
           FOR UPDATE OF s SKIP LOCKED`,
          [row.class_id]
        );
        if (nextScheduled.rowCount) {
          await client.query("UPDATE attendance_sessions SET status='open' WHERE id=$1", [nextScheduled.rows[0].id]);
          startedToNotify.push({ classId: row.class_id, className: nextScheduled.rows[0].class_name || 'Class' });
        }
      }
      await client.query('COMMIT');
      for (const item of startedToNotify) {
        void notifyClassStudents(item.classId, `Attendance open · ${item.className}`, `${item.className} next attendance session is now live. Check in now!`);
      }
    } catch {
      try { await client.query('ROLLBACK'); } catch {}
    } finally {
      client.release();
      autoAdvancePromise = null;
    }
  })();

  return autoAdvancePromise;
}

async function listSessions(user, { status, classId, page = 1, limit = 100 }) {
  await autoAdvanceExpiredSessions();
  const values = [];
  const conditions = [];
  if (status) { values.push(status); conditions.push(`a.status = $${values.length}`); }
  if (classId) { values.push(classId); conditions.push(`a.class_id = $${values.length}`); }
  if (user.role === 'teacher') { values.push(user.id); conditions.push(`c.teacher_id = $${values.length}`); }
  if (user.role === 'student') {
    values.push(user.id);
    conditions.push(`EXISTS (SELECT 1 FROM class_enrollments ce JOIN students st ON st.id=ce.student_id WHERE ce.class_id=c.id AND st.user_id=$${values.length})`);
    if (status === 'open') conditions.push('a.end_time > NOW()');
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const count = await pool.query(`SELECT COUNT(*)::int AS total FROM attendance_sessions a JOIN classes c ON c.id=a.class_id ${where}`, values);
  values.push(limit, (page - 1) * limit);
  const result = await pool.query(
    `SELECT a.id, a.class_id, a.start_time, a.end_time, a.late_after_minutes, a.methods_enabled,
            a.end_time > NOW() AS is_before_end,
            a.require_geofence, a.status, c.name AS class_name, c.subject AS class_subject,
            jsonb_build_object('id', c.id, 'name', c.name, 'subject', c.subject, 'room', c.room) AS class
     FROM attendance_sessions a JOIN classes c ON c.id=a.class_id
     ${where} ORDER BY a.start_time DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );
  return { items: result.rows, total: count.rows[0].total, page, limit, total_pages: Math.max(1, Math.ceil(count.rows[0].total / limit)) };
}

async function getSession(user, id) {
  await autoAdvanceExpiredSessions();
  const session = await sessionAccessible(user, id);
  if (!session) return null;
  const result = await pool.query(
    `SELECT a.id, a.class_id, a.start_time, a.end_time, a.late_after_minutes, a.methods_enabled,
            a.end_time > NOW() AS is_before_end,
            a.require_geofence, a.status, c.name AS class_name, c.subject AS class_subject,
            jsonb_build_object('id', c.id, 'name', c.name, 'subject', c.subject, 'room', c.room) AS class
     FROM attendance_sessions a JOIN classes c ON c.id=a.class_id WHERE a.id=$1`, [id]);
  const detail = result.rows[0];
  const roster = await pool.query(
    `SELECT s.id, s.user_id, s.student_id AS student_code, s.full_name, s.email,
            EXISTS(SELECT 1 FROM student_photos sp WHERE sp.student_id=s.id) AS has_photo,
            EXISTS(SELECT 1 FROM users u WHERE u.id=s.user_id AND u.avatar_path IS NOT NULL AND u.avatar_path <> '') AS has_avatar,
            CASE WHEN a.id IS NULL THEN NULL ELSE jsonb_build_object(
              'id', a.id, 'status', CASE a.status WHEN 'Present' THEN 'P' WHEN 'Late' THEN 'T' WHEN 'Absent' THEN 'U' ELSE 'E' END,
              'note', a.note, 'method', a.method, 'checked_in_at', a.created_at
            ) END AS attendance
     FROM class_enrollments ce JOIN students s ON s.id=ce.student_id
     LEFT JOIN attendance a ON a.session_id=$1 AND a.student_id=s.id
     WHERE ce.class_id=$2 ORDER BY s.full_name`, [id, session.class_id]);
  const counts = { P: 0, T: 0, U: 0, E: 0 };
  for (const student of roster.rows) if (student.attendance) counts[student.attendance.status] += 1;
  counts.remaining = roster.rows.length - counts.P - counts.T - counts.U - counts.E;
  return { ...detail, students: roster.rows, counts };
}

async function createSession(user, input) {
  if (!(await classService.canManageClass(user, input.class_id))) fail('You do not have permission to manage this class', 403);
  const methods = [...new Set(input.methods_enabled || ['manual'])];
  if (!methods.length || methods.some((method) => !allowedMethods.has(method))) fail('At least one supported attendance method is required');
  if (new Date(input.end_time) <= new Date(input.start_time)) fail('Session end time must be after its start time');
  if (isEnabled(input.require_geofence)) {
    const settings = await pool.query('SELECT geofence_enabled, geofence_lat, geofence_lng, geofence_radius_m FROM school_settings WHERE singleton=TRUE');
    const row = settings.rows[0];
    if (!row?.geofence_enabled || row.geofence_lat == null || row.geofence_lng == null || !row.geofence_radius_m) {
      fail('Configure the school geofence before requiring it for a session', 400);
    }
  }
  const result = await pool.query(
    `INSERT INTO attendance_sessions (class_id, start_time, end_time, late_after_minutes, methods_enabled, require_geofence, created_by)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7) RETURNING id`,
    [input.class_id, input.start_time, input.end_time, input.late_after_minutes ?? 10, JSON.stringify(methods), isEnabled(input.require_geofence), user.id]
  );
  await writeAudit(pool, user.id, 'session.created', 'session', result.rows[0].id, null, input);
  const createdSession = await getSession(user, result.rows[0].id);
  const clsName = createdSession?.class?.name || 'Class';
  const startText = new Date(input.start_time).toLocaleString();
  void notifyClassStudents(input.class_id, `Session scheduled · ${clsName}`, `A new ${clsName} session is scheduled for ${startText}.`);
  if (createdSession?.class?.teacher_id && Number(createdSession.class.teacher_id) !== Number(user.id)) {
    void notifyUsers([createdSession.class.teacher_id], `Session scheduled · ${clsName}`, `A new ${clsName} session was scheduled for ${startText}.`);
  }
  return createdSession;
}

async function updateSession(user, id, input) {
  const session = await sessionAccessible(user, id);
  if (!session) return null;
  const currentResult = await pool.query('SELECT * FROM attendance_sessions WHERE id=$1', [id]);
  const current = currentResult.rows[0];
  if (current.status !== 'scheduled') fail('Only scheduled sessions can be edited');
  const start = input.start_time || current.start_time;
  const end = input.end_time || current.end_time;
  if (new Date(end) <= new Date(start)) fail('Session end time must be after its start time');
  const methods = input.methods_enabled || current.methods_enabled;
  if (!methods.length || methods.some((method) => !allowedMethods.has(method))) fail('At least one supported attendance method is required');
  const requireGeofence = input.require_geofence === undefined ? current.require_geofence : isEnabled(input.require_geofence);
  if (requireGeofence) {
    const settings = await pool.query('SELECT geofence_enabled, geofence_lat, geofence_lng, geofence_radius_m FROM school_settings WHERE singleton=TRUE');
    const row = settings.rows[0];
    if (!row?.geofence_enabled || row.geofence_lat == null || row.geofence_lng == null || !row.geofence_radius_m) fail('Configure the school geofence before requiring it for a session');
  }
  await pool.query(
    `UPDATE attendance_sessions SET start_time=$1, end_time=$2, late_after_minutes=$3,
       methods_enabled=$4::jsonb, require_geofence=$5 WHERE id=$6`,
    [start, end, input.late_after_minutes ?? current.late_after_minutes, JSON.stringify(methods), requireGeofence, id]
  );
  await writeAudit(pool, user.id, 'session.updated', 'session', id, current, input);
  return getSession(user, id);
}

async function startSession(user, id) {
  const session = await sessionAccessible(user, id);
  if (!session) return null;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query('SELECT * FROM attendance_sessions WHERE id=$1 FOR UPDATE', [id]);
    if (current.rows[0].status !== 'scheduled') fail('This session is not scheduled');
    if (new Date(current.rows[0].end_time) <= new Date()) fail('This scheduled session has already ended', 409);
    const other = await client.query("SELECT 1 FROM attendance_sessions WHERE class_id=$1 AND status='open' AND id<>$2", [session.class_id, id]);
    if (other.rowCount) fail('Another attendance session is already open for this class', 409);
    await client.query("UPDATE attendance_sessions SET status='open' WHERE id=$1", [id]);
    await writeAudit(client, user.id, 'session.started', 'session', id);
    await client.query('COMMIT');
    const startedSession = await getSession(user, id);
    const clsName = startedSession?.class?.name || 'Class';
    void notifyClassStudents(session.class_id, `Attendance open · ${clsName}`, `${clsName} attendance session is now live. Check in now!`);
    return startedSession;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

async function closeSession(user, id) {
  const session = await sessionAccessible(user, id);
  if (!session) return null;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query('SELECT status, class_id, start_time FROM attendance_sessions WHERE id=$1 FOR UPDATE', [id]);
    if (!current.rowCount) { await client.query('ROLLBACK'); return null; }
    let autoStartedId = null;
    if (current.rows[0].status === 'open') {
      const date = dateOnly(current.rows[0].start_time);
      await client.query(
        `INSERT INTO attendance (student_id, attendance_date, status, session_id, method, note, updated_by)
         SELECT ce.student_id, $2::date,
                CASE WHEN EXISTS (
                  SELECT 1 FROM leave_requests lr WHERE lr.student_id=ce.student_id
                    AND lr.status='approved' AND lr.start_date <= $2::date AND lr.end_date >= $2::date
                    AND (lr.class_id IS NULL OR lr.class_id=$1)
                ) THEN 'Excused' ELSE 'Absent' END,
                $3, 'manual', 'Session closed without check-in', $4
         FROM class_enrollments ce WHERE ce.class_id=$1
         ON CONFLICT (session_id, student_id) WHERE session_id IS NOT NULL DO NOTHING`,
        [current.rows[0].class_id, date, id, user.id]
      );
      await client.query("UPDATE attendance_sessions SET status='closed' WHERE id=$1", [id]);
      await writeAudit(client, user.id, 'session.closed', 'session', id);

      const nextScheduled = await client.query(
        `SELECT id FROM attendance_sessions
         WHERE class_id=$1 AND status='scheduled' AND end_time > NOW()
         ORDER BY start_time ASC, id ASC LIMIT 1 FOR UPDATE`,
        [current.rows[0].class_id]
      );
      if (nextScheduled.rowCount) {
        autoStartedId = nextScheduled.rows[0].id;
        await client.query("UPDATE attendance_sessions SET status='open' WHERE id=$1", [autoStartedId]);
        await writeAudit(client, user.id, 'session.auto_started', 'session', autoStartedId);
      }
    }
    const counts = await client.query(
      `SELECT COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status='Present')::int AS present,
         COUNT(*) FILTER (WHERE status='Late')::int AS late,
         COUNT(*) FILTER (WHERE status='Absent')::int AS absent,
         COUNT(*) FILTER (WHERE status='Excused')::int AS excused
       FROM attendance WHERE session_id=$1`, [id]);
    await client.query('COMMIT');
    faceMatcher.clearClassCache(current.rows[0].class_id);
    const nextSession = autoStartedId ? await getSession(user, autoStartedId) : null;
    if (nextSession) {
      const clsName = nextSession.class?.name || 'Class';
      void notifyClassStudents(current.rows[0].class_id, `Attendance open · ${clsName}`, `${clsName} next attendance session is now live. Check in now!`);
    }
    return { session: await getSession(user, id), next_session: nextSession, ...counts.rows[0] };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

async function getRoster(user, id) {
  const session = await getSession(user, id);
  if (!session) return null;
  const result = await pool.query(
    `SELECT s.id, s.user_id, s.student_id AS student_code, s.full_name,
            CASE WHEN a.status='Present' THEN 'P' WHEN a.status='Late' THEN 'T' WHEN a.status='Absent' THEN 'U' WHEN a.status='Excused' THEN 'E' ELSE NULL END AS status,
            a.created_at AS checked_in_at,
            EXISTS(SELECT 1 FROM student_photos sp WHERE sp.student_id=s.id) AS has_photo,
            EXISTS(SELECT 1 FROM users u WHERE u.id=s.user_id AND u.avatar_path IS NOT NULL AND u.avatar_path <> '') AS has_avatar,
            COALESCE(fc.model='human-faceres' AND fc.dim=1024,FALSE) AS has_face_data,
            CASE WHEN fc.student_id IS NULL THEN 'pending'
                 WHEN fc.model='human-faceres' AND fc.dim=1024 THEN 'enrolled'
                 ELSE 're-enroll-required' END AS face_status
     FROM class_enrollments ce JOIN students s ON s.id=ce.student_id
     LEFT JOIN attendance a ON a.session_id=$1 AND a.student_id=s.id
     LEFT JOIN face_credentials fc ON fc.student_id=s.id
     WHERE ce.class_id=$2 ORDER BY s.full_name`, [id, session.class_id]);
  const students = result.rows;
  const counts = { total: students.length, present: 0, late: 0, absent: 0, excused: 0, waiting: 0, absent_waiting: 0, excused_waiting: 0, face_data: 0 };
  for (const student of students) {
    if (student.status === 'P') counts.present += 1;
    else if (student.status === 'T') counts.late += 1;
    else if (student.status === 'U') counts.absent += 1;
    else if (student.status === 'E') counts.excused += 1;
    else counts.waiting += 1;
    if (student.has_face_data) counts.face_data += 1;
  }
  counts.absent_waiting = counts.waiting;
  return { session_id: Number(id), status: session.status, students, counts };
}

async function generateCode(user, id) {
  const session = await sessionAccessible(user, id);
  if (!session) return null;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const active = await client.query(
      'SELECT status, start_time, end_time, late_after_minutes, start_time <= NOW() AS has_started, end_time > NOW() AS is_before_end FROM attendance_sessions WHERE id=$1 FOR UPDATE', [id]
    );
    if (active.rows[0]?.status !== 'open') fail('Open the session before generating a check-in code');
    if (!active.rows[0].is_before_end) {
      fail('This session has ended. Close it and create a new session before generating a code.', 409);
    }
    const startMs = new Date(active.rows[0].start_time).getTime();
    const endMs = new Date(active.rows[0].end_time).getTime();
    const lateMinutes = Number(active.rows[0].late_after_minutes ?? 10);
    const cutoffMs = Math.min(endMs, startMs + Math.max(0, lateMinutes) * 60_000);
    if (cutoffMs <= Date.now()) {
      await client.query('DELETE FROM session_codes WHERE session_id=$1', [id]);
      await client.query('COMMIT');
      return { code: null, expires_at: new Date(cutoffMs).toISOString(), expired: true };
    }
    let code;
    let hash;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      code = makeCheckInCode();
      hash = crypto.createHash('sha256').update(code).digest('hex');
      const collision = await client.query(
        `SELECT 1 FROM session_codes sc JOIN attendance_sessions s ON s.id=sc.session_id
         WHERE sc.code_hash=$1 AND sc.expires_at>NOW() AND s.status='open' AND sc.session_id<>$2`, [hash, id]
      );
      if (!collision.rowCount) break;
      code = null;
    }
    if (!code) fail('Could not generate a unique check-in code. Try again.', 503);
    const expiresAt = new Date(cutoffMs);
    await client.query('DELETE FROM session_codes WHERE session_id=$1', [id]);
    await client.query('INSERT INTO session_codes (session_id, code_hash, expires_at) VALUES ($1,$2,$3)', [id, hash, expiresAt]);
    await client.query('COMMIT');
    return { code: formatCheckInCode(code), expires_at: expiresAt.toISOString(), expired: false };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function rotateQr(user, id) {
  const session = await sessionAccessible(user, id);
  if (!session) return null;
  const active = await pool.query(
    'SELECT status, start_time <= NOW() AS has_started, end_time > NOW() AS is_before_end FROM attendance_sessions WHERE id=$1', [id]
  );
  if (active.rows[0]?.status !== 'open') fail('Open the session before generating a QR code');
  if (!active.rows[0].is_before_end) {
    fail('This session has ended. Close it and start a new session before generating a QR code.', 409);
  }
  const nonce = crypto.randomBytes(8).toString('base64url');
  const expiresAt = new Date(Date.now() + 60_000);
  const token = jwt.sign({ purpose: 'session-qr', session_id: Number(id), nonce }, requireSecret(), {
    expiresIn: '60s', issuer: 'attendance-tracker-api', audience: 'attendance-tracker-client'
  });
  const hash = crypto.createHash('sha256').update(nonce).digest('hex');
  await pool.query('UPDATE attendance_sessions SET qr_nonce_hash=$1, qr_expires_at=$2 WHERE id=$3', [hash, expiresAt, id]);
  return { token, expires_at: expiresAt.toISOString() };
}

async function studentForUser(userId) {
  const result = await pool.query(
    `SELECT s.id,s.student_id,s.full_name,
            EXISTS(SELECT 1 FROM student_photos sp WHERE sp.student_id=s.id) AS has_photo
     FROM students s WHERE s.user_id=$1`, [userId]);
  if (!result.rowCount) fail('This account is not linked to a student record', 403);
  return result.rows[0];
}

async function assertNotLocked(userId, action) {
  const row = await pool.query('SELECT locked_until FROM checkin_attempts WHERE user_id=$1 AND action=$2', [userId, action]);
  if (row.rows[0]?.locked_until && new Date(row.rows[0].locked_until) > new Date()) fail('Too many failed check-in attempts. Try again later.', 429);
}

async function recordFailure(userId, action) {
  await pool.query(
    `INSERT INTO checkin_attempts (user_id, action, attempts, locked_until, updated_at)
     VALUES ($1,$2,1,NULL,NOW())
     ON CONFLICT (user_id, action) DO UPDATE SET
       attempts=CASE WHEN checkin_attempts.locked_until IS NOT NULL AND checkin_attempts.locked_until <= NOW() THEN 1 ELSE checkin_attempts.attempts+1 END,
       locked_until=CASE WHEN (CASE WHEN checkin_attempts.locked_until IS NOT NULL AND checkin_attempts.locked_until <= NOW() THEN 1 ELSE checkin_attempts.attempts+1 END)>=5 THEN NOW()+INTERVAL '5 minutes' ELSE NULL END,
       updated_at=NOW()`, [userId, action]
  );
}

async function clearFailures(userId, action) {
  await pool.query('DELETE FROM checkin_attempts WHERE user_id=$1 AND action=$2', [userId, action]);
}

async function checkGeofence(sessionId, location) {
  const session = await pool.query('SELECT require_geofence FROM attendance_sessions WHERE id=$1', [sessionId]);
  if (!session.rows[0]?.require_geofence) return;
  const settings = await pool.query('SELECT geofence_enabled, geofence_lat, geofence_lng, geofence_radius_m FROM school_settings WHERE singleton=TRUE');
  const fence = settings.rows[0];
  if (!fence?.geofence_enabled || fence.geofence_lat == null || fence.geofence_lng == null || !fence.geofence_radius_m) fail('The school geofence is not configured', 503);
  const latitude = Number(location?.latitude);
  const longitude = Number(location?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) fail('Location is required for this session', 403);
  const radians = (degrees) => degrees * Math.PI / 180;
  const latDelta = radians(latitude - fence.geofence_lat);
  const lngDelta = radians(longitude - fence.geofence_lng);
  const a = Math.sin(latDelta / 2) ** 2 + Math.cos(radians(fence.geofence_lat)) * Math.cos(radians(latitude)) * Math.sin(lngDelta / 2) ** 2;
  const distance = 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  if (distance > fence.geofence_radius_m) fail('You are outside the attendance geofence', 403);
}

async function enrolled(studentId, classId) {
  const result = await pool.query('SELECT 1 FROM class_enrollments WHERE class_id=$1 AND student_id=$2', [classId, studentId]);
  return result.rowCount > 0;
}

function publicCheckin(result, student) {
  const record = result.record;
  return {
    record: {
      ...record,
      status: codeFromStatus[record.status] || record.status,
      checked_in_at: record.checked_in_at || record.created_at
    },
    student: {
      id: Number(student.id),
      full_name: student.full_name,
      student_code: student.student_id,
      has_photo: student.has_photo === true
    },
    alreadyCheckedIn: result.alreadyCheckedIn
  };
}

async function storeCheckin(sessionId, studentId, method, userId, location = {}, faceMetadata = null, skipGeofence = false) {
  const result = await pool.query(
    `SELECT id, class_id, status, start_time, end_time, late_after_minutes, methods_enabled,
            start_time <= NOW() AS has_started,
            end_time > NOW() AS is_before_end,
            NOW() > start_time + (late_after_minutes * INTERVAL '1 minute') AS is_late
     FROM attendance_sessions WHERE id=$1`, [sessionId]);
  const session = result.rows[0];
  if (!session || session.status !== 'open') fail('This attendance session is not open', 409);
  const requiredMethod = method === 'face_manual_confirm' ? 'face' : method;
  if (!session.methods_enabled.includes(requiredMethod)) fail('This attendance method is disabled for the session', 403);
  if (!(await enrolled(studentId, session.class_id))) fail('This student is not enrolled in this class', 403);
  const existing = await pool.query('SELECT id, status, attendance_date, created_at FROM attendance WHERE session_id=$1 AND student_id=$2', [sessionId, studentId]);
  if (existing.rowCount) return { record: existing.rows[0], alreadyCheckedIn: true };
  if (!session.is_before_end) fail('This attendance session has ended', 409, 'SESSION_OUTSIDE_TIME_WINDOW');
  if (!skipGeofence) await checkGeofence(sessionId, location);
  const status = session.is_late ? 'Late' : 'Present';
  const inserted = await pool.query(
    `INSERT INTO attendance (student_id, attendance_date, status, session_id, method, face_metadata)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb)
     ON CONFLICT (session_id, student_id) WHERE session_id IS NOT NULL DO NOTHING
     RETURNING id, student_id, attendance_date, status, created_at`,
    [studentId, dateOnly(session.start_time), status, sessionId, method,
      faceMetadata === null ? null : JSON.stringify(faceMetadata)]
  );
  if (!inserted.rowCount) {
    const duplicate = await pool.query('SELECT id, status, attendance_date, created_at FROM attendance WHERE session_id=$1 AND student_id=$2', [sessionId, studentId]);
    return { record: duplicate.rows[0], alreadyCheckedIn: true };
  }
  await writeAudit(pool, userId, 'attendance.checked_in', 'attendance', inserted.rows[0].id, null, {
    session_id: Number(sessionId), method, ...(faceMetadata ? { face_metadata: faceMetadata } : {})
  });
  return { record: inserted.rows[0], alreadyCheckedIn: false };
}

async function confirmFaceAttendance(user, sessionId, studentId) {
  if (!['admin', 'teacher'].includes(user.role)) fail('Staff permission is required', 403);
  const numericSessionId = Number(sessionId);
  const numericStudentId = Number(studentId);
  if (!Number.isSafeInteger(numericSessionId) || numericSessionId < 1 ||
      !Number.isSafeInteger(numericStudentId) || numericStudentId < 1) fail('Session or student ID is invalid', 400);
  const session = await sessionAccessible(user, numericSessionId);
  if (!session) return null;
  const sessionState = await pool.query(
    'SELECT status,methods_enabled,NOW() >= start_time AS is_after_start FROM attendance_sessions WHERE id=$1',
    [numericSessionId]
  );
  const current = sessionState.rows[0];
  if (!current || current.status !== 'open') fail('This attendance session is not open', 409);
  if (!current.methods_enabled.includes('face')) fail('Face attendance is disabled for this session', 403);
  const result = await storeCheckin(numericSessionId, numericStudentId, 'face_manual_confirm', user.id, {},
    { source: 'teacher_face_manual_confirm' }, true);
  if (!result.alreadyCheckedIn) {
    await writeAudit(pool, user.id, 'attendance.face_manual_confirm', 'attendance', result.record.id, null, {
      session_id: numericSessionId, student_id: numericStudentId, method: 'face_manual_confirm'
    });
  }
  const student = await pool.query(
    `SELECT s.id,s.full_name,s.student_id AS student_code,
            EXISTS(SELECT 1 FROM student_photos sp WHERE sp.student_id=s.id) AS has_photo
     FROM students s WHERE s.id=$1`, [numericStudentId]);
  if (!student.rowCount) fail('Student not found', 404);
  console.info('[FACE] manual-confirm', { session_id: numericSessionId, student_id: numericStudentId, already_checked_in: result.alreadyCheckedIn });
  return {
    student: { ...student.rows[0], id: Number(student.rows[0].id) },
    status: result.record.status,
    checked_in_at: result.record.checked_in_at || result.record.created_at,
    alreadyCheckedIn: result.alreadyCheckedIn
  };
}

async function checkInWithCode(user, { session_id, code, latitude, longitude }) {
  const normalizedCode = normalizeCheckInCode(code);
  if (!normalizedCode) fail('Invalid or expired code', 400);
  const student = await studentForUser(user.id);
  await assertNotLocked(user.id, 'code');
  const requestedSessionId = session_id === undefined || session_id === null || session_id === '' ? null : Number(session_id);
  if (requestedSessionId !== null && (!Number.isSafeInteger(requestedSessionId) || requestedSessionId < 1)) {
    fail('Session ID is invalid', 400);
  }
  const hash = crypto.createHash('sha256').update(normalizedCode).digest('hex');
  const row = await pool.query(
    `SELECT sc.session_id FROM session_codes sc
     JOIN attendance_sessions s ON s.id=sc.session_id
     JOIN class_enrollments ce ON ce.class_id=s.class_id AND ce.student_id=$3
     WHERE sc.code_hash=$1 AND sc.expires_at>NOW() AND s.status='open' AND s.end_time>NOW()
       AND ($2::bigint IS NULL OR sc.session_id=$2)
     ORDER BY sc.created_at DESC LIMIT 2`, [hash, requestedSessionId, student.id]
  );
  if (!row.rowCount || row.rowCount > 1) { await recordFailure(user.id, 'code'); fail('Invalid or expired code', 401); }
  await clearFailures(user.id, 'code');
  return publicCheckin(await storeCheckin(row.rows[0].session_id, student.id, 'code', user.id, { latitude, longitude }), student);
}

async function checkInWithQr(user, token, location = {}) {
  const student = await studentForUser(user.id);
  await assertNotLocked(user.id, 'qr');
  let payload;
  try { payload = jwt.verify(token, requireSecret(), { issuer: 'attendance-tracker-api', audience: 'attendance-tracker-client' }); }
  catch { await recordFailure(user.id, 'qr'); fail('The QR code is invalid or expired', 401); }
  if (payload.purpose !== 'session-qr') { await recordFailure(user.id, 'qr'); fail('The QR code is invalid or expired', 401); }
  const current = await pool.query('SELECT qr_nonce_hash, qr_expires_at FROM attendance_sessions WHERE id=$1', [payload.session_id]);
  const hash = crypto.createHash('sha256').update(payload.nonce || '').digest('hex');
  if (!current.rowCount || current.rows[0].qr_nonce_hash !== hash || new Date(current.rows[0].qr_expires_at) < new Date()) {
    await recordFailure(user.id, 'qr'); fail('The QR code is invalid or expired', 401);
  }
  await clearFailures(user.id, 'qr');
  return publicCheckin(await storeCheckin(payload.session_id, student.id, 'qr', user.id, location), student);
}

async function issueStudentQr(user) {
  const student = await studentForUser(user.id);
  const token = jwt.sign({ purpose: 'student-kiosk-qr', student_id: Number(student.id) }, requireSecret(), {
    expiresIn: '30s', issuer: 'attendance-tracker-api', audience: 'attendance-tracker-client'
  });
  return { student_name: student.full_name, student_code: student.student_id, expires_at: new Date(Date.now() + 30_000).toISOString(), token };
}

async function checkInStudentQr(user, { session_id, token, latitude, longitude }) {
  if (!['admin', 'teacher'].includes(user.role)) fail('Staff permission is required to scan student QR codes', 403);
  const session = await sessionAccessible(user, session_id);
  if (!session) return null;
  await assertNotLocked(user.id, 'student-qr');
  let payload;
  try { payload = jwt.verify(token, requireSecret(), { issuer: 'attendance-tracker-api', audience: 'attendance-tracker-client' }); }
  catch { await recordFailure(user.id, 'student-qr'); fail('The student QR code is invalid or expired', 401); }
  if (payload.purpose !== 'student-kiosk-qr') { await recordFailure(user.id, 'student-qr'); fail('The student QR code is invalid or expired', 401); }
  await clearFailures(user.id, 'student-qr');
  const studentResult = await pool.query(
    `SELECT s.id,s.student_id,s.full_name,
            EXISTS(SELECT 1 FROM student_photos sp WHERE sp.student_id=s.id) AS has_photo
     FROM students s WHERE s.id=$1`, [payload.student_id]);
  if (!studentResult.rowCount) fail('Student record not found', 404);
  return publicCheckin(await storeCheckin(session_id, payload.student_id, 'qr', user.id, { latitude, longitude }), studentResult.rows[0]);
}

async function saveManualAttendance(user, sessionId, records) {
  const session = await sessionAccessible(user, sessionId);
  if (!session) return null;
  const students = [];
  for (const item of records) {
    const status = statusFromCode[item.status] || item.status;
    if (!Object.values(statusFromCode).includes(status)) fail('Attendance status is invalid');
    if (!(await enrolled(item.student_id, session.class_id))) fail(`Student ${item.student_id} is not enrolled in this class`, 400);
    const result = await pool.query(
      `INSERT INTO attendance (student_id, attendance_date, status, session_id, method, note, updated_by)
       VALUES ($1,$2,$3,$4,'manual',$5,$6)
       ON CONFLICT (session_id, student_id) WHERE session_id IS NOT NULL
       DO UPDATE SET status=EXCLUDED.status, note=EXCLUDED.note, updated_by=EXCLUDED.updated_by
       RETURNING id, student_id, attendance_date, status, note, created_at`,
      [item.student_id, dateOnly((await pool.query('SELECT start_time FROM attendance_sessions WHERE id=$1', [sessionId])).rows[0].start_time), status, sessionId, item.note || null, user.id]
    );
    students.push(result.rows[0]);
  }
  if (records.length) await writeAudit(pool, user.id, 'attendance.manual_saved', 'session', sessionId, null, { record_count: records.length });
  return students;
}

async function updateAttendance(user, id, input) {
  const recordResult = await pool.query('SELECT a.*, s.class_id FROM attendance a LEFT JOIN attendance_sessions s ON s.id=a.session_id WHERE a.id=$1', [id]);
  const record = recordResult.rows[0];
  if (!record) return null;
  if (user.role === 'student' || (user.role === 'teacher' && (!record.class_id || !(await classService.canManageClass(user, record.class_id))))) fail('You do not have permission to edit this attendance record', 403);
  const status = statusFromCode[input.status] || input.status;
  if (!Object.values(statusFromCode).includes(status)) fail('Attendance status is invalid');
  const updated = await pool.query(
    `UPDATE attendance SET status=$1, note=$2, edited_reason=$3, updated_by=$4
     WHERE id=$5 RETURNING id, student_id, attendance_date, status, note, created_at`,
    [status, input.note ?? record.note, input.reason ?? record.edited_reason, user.id, id]
  );
  await writeAudit(pool, user.id, 'attendance.updated', 'attendance', id, { status: record.status, note: record.note }, { status, note: input.note ?? record.note }, input.reason || null);
  return updated.rows[0];
}

module.exports = {
  autoAdvanceExpiredSessions,
  listSessions, getSession, getRoster, createSession, updateSession, startSession, closeSession, generateCode, rotateQr,
  storeCheckin, checkInWithCode, checkInWithQr, issueStudentQr, checkInStudentQr, saveManualAttendance, updateAttendance, confirmFaceAttendance,
  studentForUser, statusFromCode, codeFromStatus, normalizeCheckInCode, makeCheckInCode
};
