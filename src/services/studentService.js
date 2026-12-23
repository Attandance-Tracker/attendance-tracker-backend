const pool = require('../config/database');

async function listStudents(search) {
  const term = search ? `%${search}%` : null;
  const result = await pool.query(
    `SELECT id, student_id, full_name, gender, email, phone, created_at
     FROM students
     WHERE $1::text IS NULL
        OR student_id ILIKE $1
        OR full_name ILIKE $1
        OR COALESCE(email, '') ILIKE $1
     ORDER BY full_name, id`,
    [term]
  );
  return result.rows;
}

async function getStudent(id) {
  const result = await pool.query(
    `SELECT id, student_id, full_name, gender, email, phone, created_at
     FROM students WHERE id = $1`,
    [id]
  );
  return result.rows[0] || null;
}

async function createStudent(student) {
  const result = await pool.query(
    `INSERT INTO students (student_id, full_name, gender, email, phone)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, student_id, full_name, gender, email, phone, created_at`,
    [student.student_id, student.full_name, student.gender || null, student.email || null, student.phone || null]
  );
  return result.rows[0];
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
     RETURNING id, student_id, full_name, gender, email, phone, created_at`,
    [updated.student_id, updated.full_name, updated.gender, updated.email, updated.phone, id]
  );
  return result.rows[0];
}

async function deleteStudent(id) {
  const result = await pool.query('DELETE FROM students WHERE id = $1 RETURNING id', [id]);
  return result.rowCount > 0;
}

module.exports = { listStudents, getStudent, createStudent, updateStudent, deleteStudent };
