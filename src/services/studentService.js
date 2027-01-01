const pool = require('../config/database');

async function listStudents({ search, classId, membership, isActive, page = 1, limit = 100, userId, teacherId, excludeStaff = false } = {}) {
  const conditions = [];
  const values = [];
  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(s.student_id ILIKE $${values.length} OR s.full_name ILIKE $${values.length} OR COALESCE(s.email, '') ILIKE $${values.length})`);
  }
  if (userId) {
    values.push(userId);
    conditions.push(`s.user_id = $${values.length}`);
  }
  if (teacherId) {
    values.push(teacherId);
    conditions.push(`EXISTS (SELECT 1 FROM class_enrollments e JOIN classes c ON c.id=e.class_id WHERE e.student_id=s.id AND c.teacher_id=$${values.length} AND c.archived_at IS NULL)`);
  }
  if (excludeStaff) conditions.push(`(u.id IS NULL OR u.role = 'student')`);
  if (isActive !== undefined && isActive !== '') {
    values.push(isActive === true || isActive === 'true');
    conditions.push(`COALESCE(u.is_active,FALSE)=$${values.length}`);
  }
  if (classId) {
    values.push(classId);
    conditions.push(membership === 'available'
      ? `NOT EXISTS (SELECT 1 FROM class_enrollments e WHERE e.class_id=$${values.length} AND e.student_id=s.id)`
      : `EXISTS (SELECT 1 FROM class_enrollments e WHERE e.class_id=$${values.length} AND e.student_id=s.id)`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const count = await pool.query(`SELECT COUNT(*)::int AS total FROM students s LEFT JOIN users u ON u.id=s.user_id ${where}`, values);
  values.push(limit, (page - 1) * limit);
  const result = await pool.query(
    `SELECT s.id, s.student_id, s.student_id AS student_code, s.full_name, s.gender, s.email, s.phone, s.created_at,
            s.photo_consent_at, EXISTS(SELECT 1 FROM student_photos sp WHERE sp.student_id=s.id) AS has_photo,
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
    `SELECT s.id, s.student_id, s.student_id AS student_code, s.full_name, s.gender, s.email, s.phone, s.created_at,
            s.photo_consent_at, EXISTS(SELECT 1 FROM student_photos sp WHERE sp.student_id=s.id) AS has_photo,
            u.is_active,
            COALESCE((SELECT jsonb_agg(c.name ORDER BY c.name) FROM class_enrollments ce JOIN classes c ON c.id=ce.class_id WHERE ce.student_id=s.id AND c.archived_at IS NULL),'[]'::jsonb) AS class_names,
            (SELECT COUNT(*)::int FROM class_enrollments ce JOIN classes c ON c.id=ce.class_id WHERE ce.student_id=s.id AND c.archived_at IS NULL) AS class_count
     FROM students s LEFT JOIN users u ON u.id=s.user_id WHERE s.id = $1`,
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
    const result = await client.query(
      `INSERT INTO students (student_id, full_name, gender, email, phone)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, student_id, student_id AS student_code, full_name, gender, email, phone, created_at,
                 photo_consent_at, FALSE AS has_photo`,
      [student.student_id, student.full_name, student.gender || null, student.email || null, student.phone || null]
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
  const current = await getStudent(id);
  if (!current) return null;

  const updated = {
    student_id: student.student_id === undefined ? current.student_id : student.student_id,
    full_name: student.full_name === undefined ? current.full_name : student.full_name,
    gender: student.gender === undefined ? current.gender : student.gender,
    email: student.email === undefined ? current.email : student.email,
    phone: student.phone === undefined ? current.phone : student.phone
  };
  const result = await pool.query(
    `UPDATE students SET student_id = $1, full_name = $2, gender = $3, email = $4, phone = $5
     WHERE id = $6
     RETURNING id, student_id, student_id AS student_code, full_name, gender, email, phone, created_at,
               photo_consent_at, EXISTS(SELECT 1 FROM student_photos sp WHERE sp.student_id=students.id) AS has_photo`,
    [updated.student_id, updated.full_name, updated.gender, updated.email, updated.phone, id]
  );
  return result.rows[0];
}

async function deleteStudent(id) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query('SELECT id, user_id FROM students WHERE id=$1 FOR UPDATE', [id]);
    if (!current.rows[0]) {
      await client.query('ROLLBACK');
      return false;
    }
    if (current.rows[0].user_id) {
      throw Object.assign(new Error('Delete or unlink this student\'s login account from the Users page before deleting the student record.'), { status: 409 });
    }
    await client.query('DELETE FROM attendance WHERE student_id=$1', [id]);
    const result = await client.query('DELETE FROM students WHERE id = $1 RETURNING id', [id]);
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
