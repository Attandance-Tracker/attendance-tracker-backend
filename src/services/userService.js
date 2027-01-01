const bcrypt = require('bcrypt');
const pool = require('../config/database');
const { writeAudit } = require('./auditService');

const publicUserSql = `SELECT u.id, u.username, u.email, u.full_name, u.phone, u.language,
                             u.role, u.is_active, u.created_at, s.id AS student_db_id,
                             s.student_id AS student_code, s.gender
                      FROM users u LEFT JOIN students s ON s.user_id = u.id`;

async function listUsers({ search, role, is_active, page = 1, limit = 25 }) {
  const values = [];
  const conditions = [];
  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(u.email ILIKE $${values.length} OR u.username ILIKE $${values.length}
      OR COALESCE(u.full_name, '') ILIKE $${values.length} OR COALESCE(s.student_id, '') ILIKE $${values.length})`);
  }
  if (role) {
    values.push(role);
    conditions.push(`u.role = $${values.length}`);
  }
  if (is_active !== undefined) {
    values.push(is_active === 'true');
    conditions.push(`u.is_active = $${values.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const count = await pool.query(
    `SELECT COUNT(*)::int AS total FROM users u LEFT JOIN students s ON s.user_id = u.id ${where}`,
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

async function linkOrCreateStudent(client, userId, studentCode, details = {}) {
  const result = await client.query(
    'SELECT id, user_id FROM students WHERE student_id = $1 FOR UPDATE',
    [studentCode]
  );
  let student = result.rows[0];
  if (!student) {
    const created = await client.query(
      `INSERT INTO students (student_id, full_name, gender, email, phone)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, user_id`,
      [studentCode, details.full_name || 'Student', details.gender || null, details.email || null, details.phone || null]
    );
    student = created.rows[0];
  }
  if (student.user_id && Number(student.user_id) !== Number(userId)) {
    throw Object.assign(new Error('That student is already linked to another account'), { status: 409 });
  }
  await client.query('UPDATE students SET user_id = NULL WHERE user_id = $1 AND id <> $2', [userId, student.id]);
  await client.query('UPDATE students SET user_id = $1 WHERE id = $2', [userId, student.id]);
}

async function createUser(input, actorId = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const passwordHash = await bcrypt.hash(input.password, 12);
    const email = input.email.toLowerCase();
    const baseUsername = email.split('@')[0].replace(/[^a-z0-9_.-]/g, '').slice(0, 38) || 'user';
    const username = `${baseUsername}-${require('crypto').randomBytes(4).toString('hex')}`;
    const inserted = await client.query(
      `INSERT INTO users (username, email, password_hash, full_name, phone, language, role)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [username, email, passwordHash, input.full_name, input.phone || null, input.language || 'en', input.role]
    );
    const id = inserted.rows[0].id;
    if (input.role === 'student') await attachStudent(client, id, input);
    else if (input.student_code) await linkOrCreateStudent(client, id, input.student_code, input);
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
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT id, role, full_name, email, phone FROM users WHERE id = $1 FOR UPDATE', [id]);
    if (!existing.rows[0]) {
      await client.query('ROLLBACK');
      return null;
    }
    const role = input.role || existing.rows[0].role;
    const linkedStudent = await client.query('SELECT id, student_id, gender FROM students WHERE user_id = $1 FOR UPDATE', [id]);
    await client.query(
      `UPDATE users SET full_name = COALESCE($1, full_name), phone = $2,
         language = COALESCE($3, language), role = $4 WHERE id = $5`,
      [input.full_name ?? null, input.phone ?? null, input.language ?? null, role, id]
    );
    if (role === 'student') {
      const currentStudentCode = linkedStudent.rows[0]?.student_id;
      const studentCode = input.student_code || currentStudentCode;
      if (!studentCode) throw Object.assign(new Error('Student code is required for student accounts'), { status: 400 });
      await attachStudent(client, id, {
        ...input,
        student_code: studentCode,
        full_name: input.full_name || (await client.query('SELECT full_name FROM users WHERE id=$1', [id])).rows[0].full_name,
        email: (await client.query('SELECT email FROM users WHERE id=$1', [id])).rows[0].email
      });
    } else if (Object.prototype.hasOwnProperty.call(input, 'student_code')) {
      const studentCode = String(input.student_code || '').trim();
      if (studentCode) {
        await linkOrCreateStudent(client, id, studentCode, {
          full_name: input.full_name || existing.rows[0].full_name,
          gender: input.gender || linkedStudent.rows[0]?.gender || null,
          email: existing.rows[0].email,
          phone: input.phone ?? existing.rows[0].phone
        });
      }
      else await client.query('UPDATE students SET user_id = NULL WHERE user_id = $1', [id]);
    } else if (existing.rows[0].role === 'student') {
      await client.query('UPDATE students SET user_id = NULL WHERE user_id = $1', [id]);
    }
    await writeAudit(client, actorId, 'user.updated', 'user', id, { role: existing.rows[0].role }, { role });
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
