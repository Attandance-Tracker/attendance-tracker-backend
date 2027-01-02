const bcrypt = require('bcrypt');
const pool = require('../config/database');
const { writeAudit } = require('./auditService');

let genderColumnReady = null;
function ensureGenderColumn() {
  if (!genderColumnReady) {
    genderColumnReady = pool
      .query(
        `ALTER TABLE users
         ADD COLUMN IF NOT EXISTS gender VARCHAR(10) CHECK (gender IN ('Male', 'Female', 'Other')),
         ADD COLUMN IF NOT EXISTS staff_code VARCHAR(50)`
      )
      .catch((error) => {
        genderColumnReady = null;
        throw error;
      });
  }
  return genderColumnReady;
}

const publicUserSql = `SELECT u.id, u.username, u.email, u.full_name, u.phone, u.language,
                             u.role, u.is_active, u.created_at, u.staff_code,
                             (u.avatar_path IS NOT NULL AND u.avatar_path <> '') AS has_avatar,
                             s.id AS student_db_id,
                             s.student_id AS student_code, COALESCE(u.gender, s.gender) AS gender,
                             t.id AS teacher_db_id, t.teacher_code
                      FROM users u LEFT JOIN students s ON s.user_id = u.id
                      LEFT JOIN teachers t ON t.user_id = u.id`;

async function listUsers({ search, role, class_id, is_active, page = 1, limit = 25 }) {
  await ensureGenderColumn();
  const values = [];
  const conditions = [];
  if (search) {
    const cleanSearch = String(search).trim().replace(/^@+/, '');
    values.push(`%${cleanSearch}%`);
    conditions.push(`(u.email ILIKE $${values.length}
      OR COALESCE(u.username, '') ILIKE $${values.length}
      OR COALESCE(u.full_name, '') ILIKE $${values.length}
      OR COALESCE(s.student_id, '') ILIKE $${values.length}
      OR COALESCE(t.teacher_code, '') ILIKE $${values.length}
      OR COALESCE(u.staff_code, '') ILIKE $${values.length}
      OR ('ADM-' || LPAD(u.id::text, 3, '0')) ILIKE $${values.length}
      OR ('TCH-' || LPAD(u.id::text, 3, '0')) ILIKE $${values.length}
      OR u.id::text ILIKE $${values.length})`);
  }
  if (role) {
    values.push(role);
    conditions.push(`u.role = $${values.length}`);
  }
  if (class_id) {
    values.push(Number(class_id));
    conditions.push(`(EXISTS (SELECT 1 FROM classes c WHERE c.id = $${values.length} AND c.teacher_id = u.id AND c.archived_at IS NULL)
      OR EXISTS (SELECT 1 FROM class_enrollments ce WHERE ce.class_id = $${values.length} AND ce.student_id = s.id))`);
  }
  if (is_active !== undefined) {
    values.push(is_active === 'true');
    conditions.push(`u.is_active = $${values.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const count = await pool.query(
    `SELECT COUNT(*)::int AS total FROM users u LEFT JOIN students s ON s.user_id = u.id LEFT JOIN teachers t ON t.user_id = u.id ${where}`,
    values
  );
  values.push(limit, (page - 1) * limit);
  const result = await pool.query(
    `${publicUserSql} ${where} ORDER BY u.full_name NULLS LAST, u.email LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );
  return { items: result.rows, total: count.rows[0].total, page, limit, total_pages: Math.max(1, Math.ceil(count.rows[0].total / limit)) };
}

async function getUser(id) {
  await ensureGenderColumn();
  const result = await pool.query(`${publicUserSql} WHERE u.id = $1`, [id]);
  return result.rows[0] || null;
}

async function attachStudent(client, userId, details) {
  if (!details.student_code) throw Object.assign(new Error('Student code is required for student accounts'), { status: 400 });
  const result = await client.query('SELECT id, user_id FROM students WHERE student_id = $1 FOR UPDATE', [details.student_code]);
  let student = result.rows[0];
  if (student?.user_id && Number(student.user_id) !== Number(userId)) {
    throw Object.assign(new Error('That student is already linked to an account'), { status: 409 });
  }
  if (!student) {
    const created = await client.query(
      `INSERT INTO students (student_id, full_name, gender, email, phone)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [details.student_code, details.full_name, details.gender || null, details.email, details.phone || null]
    );
    student = created.rows[0];
  } else {
    await client.query(
      `UPDATE students SET full_name = $1, gender = $2, email = $3, phone = $4 WHERE id = $5`,
      [details.full_name, details.gender || null, details.email, details.phone || null, student.id]
    );
  }
  // A user can have only one linked student record. Keep any previous student
  // row and its attendance history, but release the account link before moving.
  await client.query('UPDATE students SET user_id = NULL WHERE user_id = $1 AND id <> $2', [userId, student.id]);
  await client.query('UPDATE students SET user_id = $1 WHERE id = $2', [userId, student.id]);
}

async function syncTeacherProfile(client, userId, details) {
  const customCode = String(details.teacher_code || '').trim();
  const existing = await client.query('SELECT teacher_code FROM teachers WHERE user_id = $1', [userId]);
  const teacherCode = customCode || existing.rows[0]?.teacher_code || `TCH-${String(userId).padStart(6, '0')}`;
  if (customCode) {
    const dup = await client.query(
      'SELECT 1 FROM teachers WHERE LOWER(teacher_code) = LOWER($1) AND user_id <> $2',
      [customCode, userId]
    );
    if (dup.rowCount) {
      throw Object.assign(new Error(`Teacher ID ${customCode} is already in use.`), { status: 409 });
    }
  }
  await client.query(
    `INSERT INTO teachers (user_id, teacher_code, full_name, email, phone)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id) DO UPDATE SET
       teacher_code = EXCLUDED.teacher_code,
       full_name = EXCLUDED.full_name,
       email = EXCLUDED.email,
       phone = EXCLUDED.phone,
       updated_at = NOW()`,
    [userId, teacherCode, details.full_name || details.username || 'Teacher', details.email, details.phone || null]
  );
}

async function createUser(input, actorId = null) {
  await ensureGenderColumn();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const passwordHash = await bcrypt.hash(input.password, 12);
    const email = input.email.toLowerCase();
    const requestedHandle = String(input.username || '')
      .trim()
      .replace(/^@+/, '')
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '')
      .slice(0, 40);
    const fallbackHandle = String(input.full_name || email.split('@')[0] || 'user')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 40) || 'user';
    const baseUsername = requestedHandle || fallbackHandle;
    let username = baseUsername;
    const existingHandle = await client.query('SELECT 1 FROM users WHERE LOWER(username) = LOWER($1)', [username]);
    if (existingHandle.rowCount) {
      if (requestedHandle) {
        throw Object.assign(new Error(`Username @${requestedHandle} is already taken.`), { status: 409 });
      }
      username = `${baseUsername}${require('crypto').randomBytes(2).toString('hex')}`;
    }
    const requestedStaffCode = input.role === 'admin' ? (String(input.staff_code || '').trim() || null) : null;
    if (requestedStaffCode) {
      const dupStaff = await client.query('SELECT 1 FROM users WHERE LOWER(staff_code) = LOWER($1)', [requestedStaffCode]);
      if (dupStaff.rowCount) {
        throw Object.assign(new Error(`Admin ID ${requestedStaffCode} is already in use.`), { status: 409 });
      }
    }
    const inserted = await client.query(
      `INSERT INTO users (username, email, password_hash, full_name, gender, phone, language, role, staff_code)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [username, email, passwordHash, input.full_name, input.gender || null, input.phone || null, input.language || 'en', input.role, requestedStaffCode]
    );
    const id = inserted.rows[0].id;
    if (input.role === 'student') await attachStudent(client, id, input);
    else if (input.role === 'teacher') {
      await syncTeacherProfile(client, id, { ...input, username });
    }
    await writeAudit(client, actorId, 'user.created', 'user', id, null, { email, role: input.role });
    await client.query('COMMIT');
    return getUser(id);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function updateUser(id, input, actorId = null) {
  if (input.password && Number(id) === Number(actorId)) {
    throw Object.assign(new Error('Change your own password from the Profile page using your current password.'), { status: 400 });
  }
  await ensureGenderColumn();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT id, role, username, full_name, gender, email, phone, staff_code FROM users WHERE id = $1 FOR UPDATE', [id]);
    if (!existing.rows[0]) {
      await client.query('ROLLBACK');
      return null;
    }
    const role = input.role || existing.rows[0].role;
    const email = input.email === undefined ? existing.rows[0].email : String(input.email).trim().toLowerCase();
    const fullName = input.full_name ?? existing.rows[0].full_name;
    const gender = input.gender === undefined ? existing.rows[0].gender : (input.gender || null);
    const phone = input.phone === undefined ? existing.rows[0].phone : (input.phone || null);
    let nextStaffCode = existing.rows[0].staff_code || null;
    if (role === 'admin' && input.staff_code !== undefined) {
      const cleanedStaff = String(input.staff_code || '').trim() || null;
      if (cleanedStaff && cleanedStaff.toLowerCase() !== String(existing.rows[0].staff_code || '').toLowerCase()) {
        const dupStaff = await client.query('SELECT 1 FROM users WHERE LOWER(staff_code) = LOWER($1) AND id <> $2', [cleanedStaff, id]);
        if (dupStaff.rowCount) {
          throw Object.assign(new Error(`Admin ID ${cleanedStaff} is already in use.`), { status: 409 });
        }
      }
      nextStaffCode = cleanedStaff;
    }
    let nextUsername = existing.rows[0].username;
    if (input.username) {
      const cleanedHandle = String(input.username).trim().replace(/^@+/, '').toLowerCase().replace(/[^a-z0-9._-]+/g, '').slice(0, 40);
      if (cleanedHandle && cleanedHandle !== String(existing.rows[0].username || '').toLowerCase()) {
        const dup = await client.query('SELECT 1 FROM users WHERE LOWER(username) = LOWER($1) AND id <> $2', [cleanedHandle, id]);
        if (dup.rowCount) throw Object.assign(new Error(`Username @${cleanedHandle} is already taken.`), { status: 409 });
        nextUsername = cleanedHandle;
      }
    }
    const passwordHash = input.password ? await bcrypt.hash(input.password, 12) : null;
    const linkedStudent = await client.query('SELECT id, student_id, gender FROM students WHERE user_id = $1 FOR UPDATE', [id]);
    await client.query(
      `UPDATE users SET full_name = $1, email = $2, phone = $3,
         language = COALESCE($4, language), role = $5,
         password_hash = COALESCE($6, password_hash),
         token_version = CASE WHEN $6::text IS NULL THEN token_version ELSE token_version + 1 END,
         username = $7, gender = $8, staff_code = $9
       WHERE id = $10`,
      [fullName, email, phone, input.language ?? null, role, passwordHash, nextUsername, gender, nextStaffCode, id]
    );
    if (passwordHash) {
      await client.query(
        'UPDATE refresh_tokens SET revoked_at=COALESCE(revoked_at,NOW()) WHERE user_id=$1', [id]
      );
    }
    if (role === 'teacher') {
      await syncTeacherProfile(client, id, { full_name: fullName, email, phone, username: nextUsername, teacher_code: input.teacher_code });
    } else {
      await client.query('DELETE FROM teachers WHERE user_id=$1', [id]);
    }
    if (role === 'student') {
      const currentStudentCode = linkedStudent.rows[0]?.student_id;
      const studentCode = input.student_code || currentStudentCode;
      if (!studentCode) throw Object.assign(new Error('Student code is required for student accounts'), { status: 400 });
      await attachStudent(client, id, {
        ...input,
        student_code: studentCode,
        full_name: fullName,
        email,
        phone,
        gender: input.gender ?? linkedStudent.rows[0]?.gender ?? null
      });
    } else if (linkedStudent.rows[0]) {
      const legacyId = linkedStudent.rows[0].id;
      const refs = await client.query(
        `SELECT (SELECT COUNT(*)::int FROM attendance WHERE student_id = $1)
              + (SELECT COUNT(*)::int FROM class_enrollments WHERE student_id = $1) AS total`,
        [legacyId]
      );
      if (Number(refs.rows[0]?.total || 0) === 0) {
        await client.query('DELETE FROM student_photos WHERE student_id = $1', [legacyId]);
        await client.query('DELETE FROM leave_requests WHERE student_id = $1', [legacyId]);
        await client.query('DELETE FROM students WHERE id = $1', [legacyId]);
      } else if (existing.rows[0].role === 'student') {
        await client.query('UPDATE students SET user_id = NULL WHERE id = $1', [legacyId]);
      }
    }
    await writeAudit(client, actorId, 'user.updated', 'user', id, { role: existing.rows[0].role }, { role, password_changed: Boolean(passwordHash) });
    await client.query('COMMIT');
    return getUser(id);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function setActive(id, isActive, actorId = null) {
  if (Number(id) === Number(actorId) && !isActive) throw Object.assign(new Error('You cannot disable your own account'), { status: 400 });
  const result = await pool.query('UPDATE users SET is_active = $1 WHERE id = $2 RETURNING id', [isActive, id]);
  if (result.rowCount) await writeAudit(pool, actorId, isActive ? 'user.enabled' : 'user.disabled', 'user', id);
  return result.rows[0] ? getUser(id) : null;
}

async function deleteUser(id, actorId = null) {
  if (Number(id) === Number(actorId)) {
    throw Object.assign(new Error('You cannot delete your own account'), { status: 400 });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const target = await client.query(
      'SELECT id, email, full_name, role, is_active FROM users WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (!target.rows[0]) {
      await client.query('ROLLBACK');
      return false;
    }
    const user = target.rows[0];
    if (user.role === 'admin' && user.is_active) {
      const admins = await client.query(
        "SELECT COUNT(*)::int AS total FROM users WHERE role = 'admin' AND is_active = TRUE"
      );
      if (admins.rows[0].total <= 1) {
        throw Object.assign(new Error('The last active administrator cannot be deleted'), { status: 409 });
      }
    }
    await writeAudit(client, actorId, 'user.deleted', 'user', id, {
      email: user.email,
      full_name: user.full_name,
      role: user.role
    }, null);
    await client.query('DELETE FROM users WHERE id = $1', [id]);
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23503') {
      throw Object.assign(new Error('This account is still required by another record and cannot be deleted.'), { status: 409 });
    }
    throw error;
  } finally {
    client.release();
  }
}

async function importUsers(rows, actorId = null) {
  if (!Array.isArray(rows) || rows.length > 500) throw Object.assign(new Error('Provide up to 500 user rows'), { status: 400 });
  const report = [];
  let created = 0;
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index] || {};
    const input = {
      full_name: String(row.full_name || '').trim(),
      email: String(row.email || '').trim(),
      password: String(row.password || ''),
      role: String(row.role || '').trim().toLowerCase(),
      student_code: String(row.student_code || '').trim() || null,
      gender: String(row.gender || '').trim() || null,
      phone: String(row.phone || '').trim() || null,
      language: String(row.language || 'en').trim().toLowerCase()
    };
    const errors = [];
    if (!input.full_name || input.full_name.length > 150) errors.push('full_name is required (up to 150 characters)');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email) || input.email.length > 254) errors.push('email must be valid');
    if (input.password.length < 8 || input.password.length > 200) errors.push('password must be 8 to 200 characters');
    if (!['teacher', 'student'].includes(input.role)) errors.push('role must be teacher or student');
    if (input.role === 'student' && (!input.student_code || input.student_code.length > 50)) errors.push('student_code is required for students');
    if (input.gender && !['Male', 'Female', 'Other'].includes(input.gender)) errors.push('gender is invalid');
    if (!['en', 'km'].includes(input.language)) errors.push('language must be en or km');
    if (errors.length) {
      report.push({ row: index + 2, email: input.email || '', status: 'failed', errors });
      continue;
    }
    try {
      await createUser(input, actorId);
      created += 1;
      report.push({ row: index + 2, email: input.email, status: 'created', errors: [] });
    } catch (error) {
      report.push({ row: index + 2, email: input.email, status: 'failed', errors: [error.status ? error.message : error.code === '23505' ? 'Email or student code already exists' : 'Account could not be created'] });
    }
  }
  return { created_count: created, failed_count: report.filter((row) => row.status === 'failed').length, rows: report };
}

module.exports = { listUsers, getUser, createUser, updateUser, setActive, deleteUser, importUsers };
