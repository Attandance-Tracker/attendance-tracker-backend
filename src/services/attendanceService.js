const pool = require('../config/database');

async function listAttendance(filters) {
  const values = [];
  const conditions = [];
  const addFilter = (sql, value) => {
    values.push(value);
    conditions.push(sql.replace('?', `$${values.length}`));
  };

  if (filters.date) addFilter('a.attendance_date = ?::date', filters.date);
  if (filters.from) addFilter('a.attendance_date >= ?::date', filters.from);
  if (filters.to) addFilter('a.attendance_date <= ?::date', filters.to);
  if (filters.status) addFilter('a.status = ?', filters.status);
  if (filters.student_id) addFilter('a.student_id = ?', Number(filters.student_id));

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const result = await pool.query(
    `SELECT a.id, a.student_id, s.student_id AS student_code, s.full_name,
            a.attendance_date, a.status, a.created_at
     FROM attendance a
     JOIN students s ON s.id = a.student_id
     ${where}
     ORDER BY a.attendance_date DESC, s.full_name`,
    values
  );
  return result.rows;
}

async function createAttendance(record) {
  const result = await pool.query(
    `INSERT INTO attendance (student_id, attendance_date, status)
     VALUES ($1, $2, $3)
     RETURNING id, student_id, attendance_date, status, created_at`,
    [record.student_id, record.attendance_date, record.status]
  );
  return result.rows[0];
}

async function updateAttendance(id, status) {
  const result = await pool.query(
    `UPDATE attendance SET status = $1
     WHERE id = $2
     RETURNING id, student_id, attendance_date, status, created_at`,
    [status, id]
  );
  return result.rows[0] || null;
}

module.exports = { listAttendance, createAttendance, updateAttendance };
