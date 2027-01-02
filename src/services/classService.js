const pool = require('../config/database');
const { writeAudit } = require('./auditService');
const { notifyUsers } = require('./notificationService');

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

async function canManageClass(user, classId, client = pool) {
  if (user.role === 'admin') return true;
  if (user.role !== 'teacher') return false;
  const result = await client.query('SELECT 1 FROM classes WHERE id = $1 AND teacher_id = $2 AND archived_at IS NULL', [classId, user.id]);
  return result.rowCount > 0;
}

async function listClasses(user, { search, page = 1, limit = 25 }) {
  const values = [];
  const where = ['c.archived_at IS NULL'];
  if (user.role === 'teacher') {
    values.push(user.id);
    where.push(`c.teacher_id = $${values.length}`);
  } else if (user.role === 'student') {
    values.push(user.id);
    where.push(`EXISTS (SELECT 1 FROM class_enrollments ce JOIN students st ON st.id = ce.student_id WHERE ce.class_id = c.id AND st.user_id = $${values.length})`);
  }
  if (search) {
    values.push(`%${search}%`);
    where.push(`(c.name ILIKE $${values.length} OR c.subject ILIKE $${values.length} OR c.term ILIKE $${values.length})`);
  }
  const clause = `WHERE ${where.join(' AND ')}`;
  const count = await pool.query(`SELECT COUNT(*)::int AS total FROM classes c ${clause}`, values);
  values.push(limit, (page - 1) * limit);
  const result = await pool.query(
    `SELECT c.id, c.name, c.subject, c.room, c.term, c.schedule, c.teacher_id,
            c.created_at, c.updated_at,
            CASE WHEN u.id IS NULL THEN NULL ELSE jsonb_build_object('id', u.id, 'full_name', u.full_name, 'email', u.email, 'avatar_url', CASE WHEN u.avatar_path IS NOT NULL THEN '/users/' || u.id || '/avatar' ELSE NULL END) END AS teacher,
            (SELECT COUNT(*)::int FROM class_enrollments ce WHERE ce.class_id = c.id) AS student_count
     FROM classes c LEFT JOIN users u ON u.id = c.teacher_id
     ${clause} ORDER BY c.term DESC, c.name
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );
  return { items: result.rows, total: count.rows[0].total, page, limit, total_pages: Math.max(1, Math.ceil(count.rows[0].total / limit)) };
}

async function getClass(id, user = null) {
  const result = await pool.query(
    `SELECT c.id, c.name, c.subject, c.room, c.term, c.schedule, c.teacher_id, c.archived_at,
            c.created_at, c.updated_at,
            CASE WHEN u.id IS NULL THEN NULL ELSE jsonb_build_object('id', u.id, 'full_name', u.full_name, 'email', u.email, 'avatar_url', CASE WHEN u.avatar_path IS NOT NULL THEN '/users/' || u.id || '/avatar' ELSE NULL END) END AS teacher,
            (SELECT COUNT(*)::int FROM class_enrollments ce WHERE ce.class_id = c.id) AS student_count
     FROM classes c LEFT JOIN users u ON u.id = c.teacher_id WHERE c.id = $1`, [id]);
  const item = result.rows[0];
  if (!item || item.archived_at) return null;
  if (user?.role === 'teacher' && Number(item.teacher_id) !== Number(user.id)) return null;
  if (user?.role === 'student') {
    const membership = await pool.query('SELECT 1 FROM class_enrollments ce JOIN students s ON s.id = ce.student_id WHERE ce.class_id = $1 AND s.user_id = $2', [id, user.id]);
    if (!membership.rowCount) return null;
  }
  return item;
}

async function createClass(user, input) {
  const teacherId = user.role === 'admin' ? (input.teacher_id || null) : user.id;
  if (teacherId) {
    const teacher = await pool.query('SELECT 1 FROM users WHERE id = $1 AND role = $2 AND is_active = TRUE', [teacherId, 'teacher']);
    if (!teacher.rowCount) fail('The selected teacher is unavailable', 400);
  }
  const result = await pool.query(
    `INSERT INTO classes (name, subject, room, term, schedule, teacher_id)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6) RETURNING *`,
    [input.name, input.subject, input.room || null, input.term, JSON.stringify(input.schedule || { days: [] }), teacherId]
  );
  await writeAudit(pool, user.id, 'class.created', 'class', result.rows[0].id, null, { name: input.name, subject: input.subject });
  return getClass(result.rows[0].id);
}

async function updateClass(user, id, input) {
  if (!(await canManageClass(user, id))) return null;
  const existing = await pool.query('SELECT * FROM classes WHERE id = $1 AND archived_at IS NULL', [id]);
  if (!existing.rowCount) return null;
  const current = existing.rows[0];
  const teacherId = user.role === 'admin' && input.teacher_id !== undefined ? (input.teacher_id || null) : current.teacher_id;
  if (teacherId) {
    const teacher = await pool.query('SELECT 1 FROM users WHERE id = $1 AND role = $2 AND is_active = TRUE', [teacherId, 'teacher']);
    if (!teacher.rowCount) fail('The selected teacher is unavailable', 400);
  }
  const updated = await pool.query(
    `UPDATE classes SET name = COALESCE($1, name), subject = COALESCE($2, subject),
       room = CASE WHEN $3 THEN $4 ELSE room END, term = COALESCE($5, term),
       schedule = COALESCE($6::jsonb, schedule), teacher_id = $7, updated_at = NOW()
     WHERE id = $8 AND archived_at IS NULL RETURNING id`,
    [input.name ?? null, input.subject ?? null, input.room !== undefined, input.room ?? null,
      input.term ?? null, input.schedule === undefined ? null : JSON.stringify(input.schedule), teacherId, id]
  );
  await writeAudit(pool, user.id, 'class.updated', 'class', id, current, input);
  return updated.rowCount ? getClass(id) : null;
}

async function archiveClass(user, id) {
  if (!(await canManageClass(user, id))) return false;
  const result = await pool.query('UPDATE classes SET archived_at = NOW(), updated_at = NOW() WHERE id = $1 AND archived_at IS NULL RETURNING id', [id]);
  if (result.rowCount) await writeAudit(pool, user.id, 'class.archived', 'class', id);
  return result.rowCount > 0;
}

async function deleteClass(user, id) {
  if (user.role !== 'admin') fail('Only administrators can delete classes', 403);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT * FROM classes WHERE id = $1 FOR UPDATE', [id]);
    if (!existing.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }

    const sessions = await client.query('SELECT 1 FROM attendance_sessions WHERE class_id = $1 LIMIT 1', [id]);
    if (sessions.rowCount) {
      fail('This class has attendance sessions and cannot be deleted. Archive it to preserve attendance history.', 409);
    }

    await writeAudit(client, user.id, 'class.deleted', 'class', id, existing.rows[0], null);
    await client.query('DELETE FROM classes WHERE id = $1', [id]);
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23503') {
      fail('This class has attendance sessions and cannot be deleted. Archive it to preserve attendance history.', 409);
    }
    throw error;
  } finally {
    client.release();
  }
}

async function listClassStudents(user, classId, { membership = 'enrolled', search = '', page = 1, limit = 100 }) {
  const item = await getClass(classId, user);
  if (!item) return null;
  if (user.role === 'student') fail('You do not have permission to manage class rosters', 403);
  if (!(await canManageClass(user, classId))) fail('You do not have permission to manage this class', 403);
  const values = [classId];
  const conditions = [
    "(u.id IS NULL OR u.role = 'student')",
    "s.student_id NOT ILIKE 'TEACH-%'",
    "s.student_id NOT ILIKE 'STAFF-%'",
    "s.student_id NOT ILIKE 'TCH-%'",
    "NOT EXISTS (SELECT 1 FROM teachers t WHERE t.user_id = s.user_id OR (s.email IS NOT NULL AND LOWER(t.email) = LOWER(s.email)))"
  ];
  if (membership === 'available') {
    conditions.push('ce.student_id IS NULL');
    conditions.push('NOT EXISTS (SELECT 1 FROM class_enrollments ce_any JOIN classes c_any ON c_any.id = ce_any.class_id WHERE ce_any.student_id = s.id AND c_any.archived_at IS NULL)');
  } else {
    conditions.push('ce.student_id IS NOT NULL');
  }
  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(s.full_name ILIKE $${values.length} OR s.student_id ILIKE $${values.length} OR COALESCE(s.email, '') ILIKE $${values.length})`);
  }
  const where = `WHERE ${conditions.join(' AND ')}`;
  const count = await pool.query(`SELECT COUNT(*)::int AS total FROM students s LEFT JOIN users u ON u.id=s.user_id LEFT JOIN class_enrollments ce ON ce.student_id=s.id AND ce.class_id=$1 ${where}`, values);
  values.push(limit, (page - 1) * limit);
  const rows = await pool.query(
    `SELECT s.id, s.student_id AS student_code, s.full_name, s.gender, s.email, s.phone
     FROM students s LEFT JOIN users u ON u.id=s.user_id LEFT JOIN class_enrollments ce ON ce.student_id=s.id AND ce.class_id=$1
     ${where} ORDER BY s.full_name LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );
  return { items: rows.rows, total: count.rows[0].total, page, limit, total_pages: Math.max(1, Math.ceil(count.rows[0].total / limit)) };
}

async function enroll(user, classId, studentIds) {
  if (!(await canManageClass(user, classId))) fail('You do not have permission to manage this class', 403);
  const uniqueIds = [...new Set(studentIds.map(Number))];
  const rows = [];
  let enrolled = 0;
  let already = 0;
  for (const studentId of uniqueIds) {
    const student = await pool.query('SELECT id FROM students WHERE id = $1', [studentId]);
    if (!student.rowCount) {
      rows.push({ student_id: String(studentId), status: 'failed', message: 'Student not found' });
      continue;
    }
    const result = await pool.query('INSERT INTO class_enrollments (class_id, student_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING student_id', [classId, studentId]);
    if (result.rowCount) {
      enrolled += 1;
      rows.push({ student_id: String(studentId), status: 'enrolled' });
    } else {
      already += 1;
      rows.push({ student_id: String(studentId), status: 'already_enrolled' });
    }
  }
  if (enrolled) {
    const enrolledIds = uniqueIds.filter((id) => rows.some((row) => row.student_id === String(id) && row.status === 'enrolled'));
    await writeAudit(pool, user.id, 'class.students_enrolled', 'class', classId, null, { student_ids: enrolledIds });
    const [clsRes, stuUsers] = await Promise.all([
      pool.query('SELECT name FROM classes WHERE id = $1', [classId]),
      pool.query('SELECT user_id FROM students WHERE id = ANY($1::bigint[]) AND user_id IS NOT NULL', [enrolledIds])
    ]);
    const clsName = clsRes.rows[0]?.name || 'a class';
    void notifyUsers(stuUsers.rows.map((r) => r.user_id), `Enrolled in ${clsName}`, `You have been added to ${clsName}.`);
  }
  return { enrolled_count: enrolled, already_enrolled_count: already, failed_count: rows.filter((row) => row.status === 'failed').length, rows };
}

async function removeEnrollment(user, classId, studentId) {
  if (!(await canManageClass(user, classId))) fail('You do not have permission to manage this class', 403);
  const result = await pool.query('DELETE FROM class_enrollments WHERE class_id = $1 AND student_id = $2 RETURNING student_id', [classId, studentId]);
  if (result.rowCount) await writeAudit(pool, user.id, 'class.student_removed', 'class', classId, { student_id: studentId }, null);
  return result.rowCount > 0;
}

async function importEnrollments(user, classId, rows) {
  if (!Array.isArray(rows) || rows.length > 1000) fail('Provide up to 1000 enrollment rows');
  if (!(await canManageClass(user, classId))) fail('You do not have permission to manage this class', 403);
  const report = [];
  let enrolledCount = 0;
  let alreadyCount = 0;
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index] || {};
    const identifier = String(row.student_code || row.student_id || row.id || row.identifier || '').trim();
    if (!identifier) {
      report.push({ row: index + 2, identifier: '', status: 'failed', message: 'Student code is required' });
      continue;
    }
    const student = await pool.query('SELECT id FROM students WHERE student_id=$1 OR id::text=$1 LIMIT 1', [identifier]);
    if (!student.rowCount) {
      report.push({ row: index + 2, identifier, status: 'failed', message: 'Student not found' });
      continue;
    }
    const result = await pool.query('INSERT INTO class_enrollments (class_id,student_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING student_id', [classId, student.rows[0].id]);
    if (result.rowCount) {
      enrolledCount += 1;
      report.push({ row: index + 2, identifier, status: 'enrolled' });
    } else {
      alreadyCount += 1;
      report.push({ row: index + 2, identifier, status: 'already_enrolled', message: 'Student is already enrolled' });
    }
  }
  if (enrolledCount) await writeAudit(pool, user.id, 'class.students_imported', 'class', classId, null, { enrolled_count: enrolledCount });
  return { enrolled_count: enrolledCount, already_enrolled_count: alreadyCount, failed_count: report.filter((row) => row.status === 'failed').length, rows: report };
}

async function listEnrollments(user) {
  const values = [];
  let scope = '';
  if (user.role === 'teacher') {
    values.push(user.id);
    scope = 'WHERE c.teacher_id=$1';
  }
  const result = await pool.query(
    `SELECT ce.class_id || ':' || ce.student_id AS id, s.id AS student_id, s.student_id AS student_code,
      s.full_name AS student_name, c.id AS class_id, c.name AS class_name,
      ce.created_at AS date, 'enrolled' AS status
     FROM class_enrollments ce JOIN students s ON s.id=ce.student_id JOIN classes c ON c.id=ce.class_id
     ${scope} ORDER BY ce.created_at DESC LIMIT 1000`, values);
  return { enrollments: result.rows, items: result.rows, total: result.rowCount };
}

module.exports = { canManageClass, listClasses, getClass, createClass, updateClass, archiveClass, deleteClass, listClassStudents, enroll, importEnrollments, listEnrollments, removeEnrollment };
