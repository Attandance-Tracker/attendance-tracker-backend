const bcrypt = require('bcrypt');
const crypto = require('crypto');
const pool = require('../config/database');

async function listStudents({ search, classId, membership, isActive, page = 1, limit = 100, userId, teacherId } = {}) {
  const conditions = [];
  const values = [];
  if (search) {
    const cleanSearch = String(search).trim().replace(/^@+/, '');
    values.push(`%${cleanSearch}%`);
    conditions.push(`(s.student_id ILIKE $${values.length}
      OR s.full_name ILIKE $${values.length}
      OR COALESCE(u.full_name, '') ILIKE $${values.length}
      OR COALESCE(s.email, '') ILIKE $${values.length}
      OR COALESCE(u.email, '') ILIKE $${values.length}
      OR COALESCE(u.username, '') ILIKE $${values.length})`);
  }
  if (userId) {
    values.push(userId);
    conditions.push(`s.user_id = $${values.length}`);
  }
  if (teacherId) {
    values.push(teacherId);
    conditions.push(`EXISTS (SELECT 1 FROM class_enrollments e JOIN classes c ON c.id=e.class_id WHERE e.student_id=s.id AND c.teacher_id=$${values.length} AND c.archived_at IS NULL)`);
  }
  conditions.push(`(u.id IS NULL OR u.role = 'student')
    AND s.student_id NOT ILIKE 'TEACH-%'
    AND s.student_id NOT ILIKE 'STAFF-%'
    AND s.student_id NOT ILIKE 'TCH-%'
    AND NOT EXISTS (
      SELECT 1 FROM teachers t
      WHERE t.user_id = s.user_id
         OR (s.email IS NOT NULL AND LOWER(t.email) = LOWER(s.email))
    )`);
  if (isActive !== undefined && isActive !== '') {
    values.push(isActive === true || isActive === 'true');
    conditions.push(`COALESCE(u.is_active,FALSE)=$${values.length}`);
  }
  if (classId) {
    if (membership === 'available') {
      conditions.push(`NOT EXISTS (SELECT 1 FROM class_enrollments e JOIN classes c ON c.id=e.class_id WHERE e.student_id=s.id AND c.archived_at IS NULL)`);
    } else {
      values.push(classId);
      conditions.push(`EXISTS (SELECT 1 FROM class_enrollments e WHERE e.class_id=$${values.length} AND e.student_id=s.id)`);
    }
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const count = await pool.query(`SELECT COUNT(*)::int AS total FROM students s LEFT JOIN users u ON u.id=s.user_id ${where}`, values);
  values.push(limit, (page - 1) * limit);
  const result = await pool.query(
    `SELECT s.id, s.user_id, s.student_id, s.student_id AS student_code,
            COALESCE(u.full_name, s.full_name) AS full_name, s.gender,
            COALESCE(u.email, s.email) AS email, u.username, s.phone, s.created_at,
            s.photo_consent_at, EXISTS(SELECT 1 FROM student_photos sp WHERE sp.student_id=s.id) AS has_photo,
            (u.avatar_path IS NOT NULL AND u.avatar_path <> '') AS has_avatar,
            u.is_active,
            COALESCE((SELECT jsonb_agg(c.name ORDER BY c.name) FROM class_enrollments ce JOIN classes c ON c.id=ce.class_id WHERE ce.student_id=s.id AND c.archived_at IS NULL),'[]'::jsonb) AS class_names,
            (SELECT COUNT(*)::int FROM class_enrollments ce JOIN classes c ON c.id=ce.class_id WHERE ce.student_id=s.id AND c.archived_at IS NULL) AS class_count
     FROM students s LEFT JOIN users u ON u.id=s.user_id ${where}
     ORDER BY s.full_name, s.id LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );
  return { items: result.rows, total: count.rows[0].total, page, limit, total_pages: Math.max(1, Math.ceil(count.rows[0].total / limit)) };
}

async function getStudent(id) {
  const result = await pool.query(
    `SELECT s.id, s.user_id, s.student_id, s.student_id AS student_code,
            COALESCE(u.full_name, s.full_name) AS full_name, s.gender,
            COALESCE(u.email, s.email) AS email, u.username, s.phone, s.created_at,
            s.photo_consent_at, EXISTS(SELECT 1 FROM student_photos sp WHERE sp.student_id=s.id) AS has_photo,
            (u.avatar_path IS NOT NULL AND u.avatar_path <> '') AS has_avatar,
            u.is_active,
            COALESCE((SELECT jsonb_agg(c.name ORDER BY c.name) FROM class_enrollments ce JOIN classes c ON c.id=ce.class_id WHERE ce.student_id=s.id AND c.archived_at IS NULL),'[]'::jsonb) AS class_names,
            (SELECT COUNT(*)::int FROM class_enrollments ce JOIN classes c ON c.id=ce.class_id WHERE ce.student_id=s.id AND c.archived_at IS NULL) AS class_count
     FROM students s LEFT JOIN users u ON u.id=s.user_id
     WHERE s.id = $1 AND (u.id IS NULL OR u.role = 'student')`,
    [id]
  );
  return result.rows[0] || null;
}

async function teacherCanViewStudent(teacherId, studentId) {
  const result = await pool.query(
    `SELECT 1 FROM class_enrollments e JOIN classes c ON c.id=e.class_id
     WHERE e.student_id=$1 AND c.teacher_id=$2 AND c.archived_at IS NULL LIMIT 1`, [studentId, teacherId]);
  return result.rowCount > 0;
}

async function createStudent(student, { classId = null, teacherId = null } = {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (classId) {
      const classResult = await client.query(
        'SELECT id, teacher_id FROM classes WHERE id=$1 AND archived_at IS NULL FOR UPDATE', [classId]
      );
      const classRow = classResult.rows[0];
      if (!classRow) throw Object.assign(new Error('Class not found.'), { status: 404 });
      if (teacherId && Number(classRow.teacher_id) !== Number(teacherId)) {
        throw Object.assign(new Error('You can add students only to your own classes.'), { status: 403 });
      }
    }
    let linkedUserId = null;
    if (student.password) {
      const requestedHandle = String(student.username || '')
        .trim()
        .replace(/^@+/, '')
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '')
        .slice(0, 40);
      const fallbackHandle = String(student.full_name || student.student_id || 'student')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '')
        .slice(0, 40) || 'student';
      const baseUsername = requestedHandle || fallbackHandle;
      let candidateUsername = baseUsername;
      const existingUser = await client.query('SELECT 1 FROM users WHERE LOWER(username) = LOWER($1)', [candidateUsername]);
      if (existingUser.rowCount) {
        if (requestedHandle) {
          throw Object.assign(new Error(`Username @${requestedHandle} is already taken.`), { status: 409 });
        }
        candidateUsername = `${baseUsername}${crypto.randomBytes(2).toString('hex')}`;
      }
      if (student.email) {
        const existingEmail = await client.query('SELECT 1 FROM users WHERE LOWER(email) = LOWER($1)', [student.email]);
        if (existingEmail.rowCount) {
          throw Object.assign(new Error('An account with this email already exists.'), { status: 409 });
        }
      }
      const passwordHash = await bcrypt.hash(String(student.password), 10);
      const userInsert = await client.query(
        `INSERT INTO users (username, email, password_hash, full_name, phone, role, is_active)
         VALUES ($1, $2, $3, $4, $5, 'student', TRUE)
         RETURNING id`,
        [candidateUsername, student.email || null, passwordHash, student.full_name, student.phone || null]
      );
      linkedUserId = userInsert.rows[0].id;
    }
    const result = await client.query(
      `INSERT INTO students (student_id, full_name, gender, email, phone, user_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, student_id, student_id AS student_code, full_name, gender, email, phone, user_id, created_at,
                 photo_consent_at, FALSE AS has_photo`,
      [student.student_id, student.full_name, student.gender || null, student.email || null, student.phone || null, linkedUserId]
    );
    if (classId) {
      await client.query(
        'INSERT INTO class_enrollments (class_id, student_id) VALUES ($1, $2)', [classId, result.rows[0].id]
      );
    }
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function updateStudent(id, student) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Lock a linked account first, matching userService's account-then-student
    // lock order and keeping account/student profile updates in one transaction.
    const linkedAccount = await client.query(
      `SELECT u.id, u.email, u.full_name, u.username FROM users u JOIN students s ON s.user_id=u.id
       WHERE s.id=$1 FOR UPDATE OF u`, [id]
    );
    const currentResult = await client.query(
      `SELECT id, student_id, full_name, gender, email, phone, user_id, created_at, photo_consent_at
       FROM students WHERE id=$1 FOR UPDATE`, [id]
    );
    const current = currentResult.rows[0];
    if (!current) {
      await client.query('COMMIT');
      return null;
    }

    const updated = {
      student_id: student.student_id === undefined ? current.student_id : student.student_id,
      full_name: student.full_name === undefined ? current.full_name : student.full_name,
      gender: student.gender === undefined ? current.gender : student.gender,
      email: student.email === undefined ? current.email : student.email,
      phone: student.phone === undefined ? current.phone : student.phone
    };
    const rawUsername = typeof student.username === 'string'
      ? student.username.trim().replace(/^@+/, '').toLowerCase()
      : '';
    const rawPassword = typeof student.password === 'string' ? student.password : '';
    let linkedUserId = current.user_id || null;
    let finalUsername = null;

    const account = linkedAccount.rows.find((row) => Number(row.id) === Number(current.user_id));
    if (account) {
      // Keep linked student details aligned to the account when fields are
      // omitted. A student contact email cannot clear the account's login email.
      if (student.full_name === undefined) updated.full_name = account.full_name;
      updated.email = student.email === undefined ? account.email : (student.email || account.email);
      finalUsername = rawUsername || account.username || null;
      if (rawUsername && rawUsername !== (account.username || '').toLowerCase()) {
        const dupUser = await client.query(
          'SELECT id FROM users WHERE LOWER(username) = $1 AND id <> $2',
          [rawUsername, account.id]
        );
        if (dupUser.rows[0]) {
          throw Object.assign(new Error('That username is already in use by another account.'), { status: 409 });
        }
      }
      if (rawPassword) {
        const passwordHash = await bcrypt.hash(rawPassword, 10);
        await client.query(
          'UPDATE users SET full_name=$1, email=$2, phone=$3, username=$4, password_hash=$5 WHERE id=$6',
          [updated.full_name, updated.email, updated.phone, finalUsername, passwordHash, account.id]
        );
      } else {
        await client.query(
          'UPDATE users SET full_name=$1, email=$2, phone=$3, username=$4 WHERE id=$5',
          [updated.full_name, updated.email, updated.phone, finalUsername, account.id]
        );
      }
    } else if (rawPassword) {
      const loginEmail = (updated.email || '').trim().toLowerCase()
        || `${String(updated.student_id || 'student').toLowerCase().replace(/[^a-z0-9]+/g, '')}.${crypto.randomBytes(3).toString('hex')}@student.local`;
      const baseHandle = rawUsername
        || String(updated.full_name || updated.student_id || 'student').toLowerCase().replace(/[^a-z0-9._-]+/g, '').slice(0, 40)
        || `student${crypto.randomBytes(2).toString('hex')}`;
      if (rawUsername) {
        const dupUser = await client.query('SELECT id FROM users WHERE LOWER(username) = $1', [rawUsername]);
        if (dupUser.rows[0]) {
          throw Object.assign(new Error('That username is already in use by another account.'), { status: 409 });
        }
      }
      finalUsername = rawUsername || `${baseHandle}-${crypto.randomBytes(3).toString('hex')}`;
      const passwordHash = await bcrypt.hash(rawPassword, 10);
      const userInsert = await client.query(
        `INSERT INTO users (full_name, email, username, phone, password_hash, role, is_active)
         VALUES ($1, $2, $3, $4, $5, 'student', TRUE)
         RETURNING id, username`,
        [updated.full_name, loginEmail, finalUsername, updated.phone, passwordHash]
      );
      linkedUserId = userInsert.rows[0].id;
      finalUsername = userInsert.rows[0].username;
    }

    const result = await client.query(
      `UPDATE students SET student_id = $1, full_name = $2, gender = $3, email = $4, phone = $5, user_id = COALESCE($6, user_id)
       WHERE id = $7
       RETURNING id, student_id, student_id AS student_code, full_name, gender, email, phone, created_at,
                 photo_consent_at, EXISTS(SELECT 1 FROM student_photos sp WHERE sp.student_id=students.id) AS has_photo`,
      [updated.student_id, updated.full_name, updated.gender, updated.email, updated.phone, linkedUserId, id]
    );
    await client.query('COMMIT');
    return { ...result.rows[0], username: finalUsername };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function deleteStudent(id) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query(
      `SELECT s.id, s.user_id, u.role AS user_role
       FROM students s
       LEFT JOIN users u ON u.id = s.user_id
       WHERE s.id = $1 FOR UPDATE OF s`,
      [id]
    );
    if (!current.rows[0]) {
      await client.query('ROLLBACK');
      return false;
    }
    const { user_id: userId, user_role: userRole } = current.rows[0];
    await client.query('DELETE FROM attendance WHERE student_id = $1', [id]);
    await client.query('DELETE FROM class_enrollments WHERE student_id = $1', [id]);
    await client.query('DELETE FROM leave_requests WHERE student_id = $1', [id]);
    await client.query('DELETE FROM student_photos WHERE student_id = $1', [id]);
    const result = await client.query('DELETE FROM students WHERE id = $1 RETURNING id', [id]);
    if (userId && userRole === 'student') {
      await client.query('DELETE FROM notifications WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM users WHERE id = $1 AND role = $2', [userId, 'student']);
    }
    await client.query('COMMIT');
    return result.rowCount > 0;
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23503') {
      throw Object.assign(new Error('This student is still linked to another account or record and cannot be deleted.'), { status: 409 });
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { listStudents, getStudent, teacherCanViewStudent, createStudent, updateStudent, deleteStudent };
