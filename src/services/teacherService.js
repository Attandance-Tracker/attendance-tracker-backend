const pool = require('../config/database');

const teacherFields = `t.id, t.user_id, t.teacher_code, t.full_name, t.email, t.phone,
                       t.created_at, t.updated_at, u.is_active`;

async function listTeachers({ search, page = 1, limit = 100 } = {}) {
  const values = [];
  const conditions = [];
  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(t.teacher_code ILIKE $${values.length} OR t.full_name ILIKE $${values.length} OR t.email ILIKE $${values.length})`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const count = await pool.query(
    `SELECT COUNT(*)::int AS total FROM teachers t JOIN users u ON u.id=t.user_id ${where}`,
    values
  );
  values.push(limit, (page - 1) * limit);
  const result = await pool.query(
    `SELECT ${teacherFields} FROM teachers t JOIN users u ON u.id=t.user_id ${where}
     ORDER BY t.full_name, t.id LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );
  return {
    items: result.rows,
    total: count.rows[0].total,
    page,
    limit,
    total_pages: Math.max(1, Math.ceil(count.rows[0].total / limit))
  };
}

async function getTeacherById(id) {
  const result = await pool.query(
    `SELECT ${teacherFields} FROM teachers t JOIN users u ON u.id=t.user_id WHERE t.id=$1`, [id]
  );
  return result.rows[0] || null;
}

async function getTeacherByUserId(userId) {
  const result = await pool.query(
    `SELECT ${teacherFields} FROM teachers t JOIN users u ON u.id=t.user_id WHERE t.user_id=$1`, [userId]
  );
  return result.rows[0] || null;
}

module.exports = { listTeachers, getTeacherById, getTeacherByUserId };
