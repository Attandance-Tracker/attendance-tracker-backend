const pool = require('../config/database');

async function list({ actor, action, entity, from, to, page = 1, limit = 50 }) {
  const values = [];
  const conditions = [];
  if (actor) {
    values.push(`%${actor}%`);
    conditions.push(`(u.id::text ILIKE $${values.length} OR COALESCE(u.full_name,'') ILIKE $${values.length} OR u.email ILIKE $${values.length})`);
  }
  if (action) { values.push(`%${action}%`); conditions.push(`al.action ILIKE $${values.length}`); }
  if (entity) { values.push(`%${entity}%`); conditions.push(`al.entity ILIKE $${values.length}`); }
  if (from) { values.push(from); conditions.push(`al.created_at >= $${values.length}::date`); }
  if (to) { values.push(to); conditions.push(`al.created_at < ($${values.length}::date + INTERVAL '1 day')`); }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const count = await pool.query(`SELECT COUNT(*)::int AS total FROM audit_logs al LEFT JOIN users u ON u.id=al.actor_id ${where}`, values);
  values.push(limit, (page - 1) * limit);
  const result = await pool.query(
    `SELECT al.id,al.action,al.entity,al.entity_id,al.old_values AS old_value,al.new_values AS new_value,
      al.reason,al.created_at,
      CASE WHEN u.id IS NULL THEN NULL ELSE jsonb_build_object('id',u.id,'full_name',u.full_name,'email',u.email,'role',u.role,'has_avatar',(u.avatar_path IS NOT NULL AND u.avatar_path <> '')) END AS actor
     FROM audit_logs al LEFT JOIN users u ON u.id=al.actor_id ${where}
     ORDER BY al.created_at DESC,al.id DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );
  return { items: result.rows, total: count.rows[0].total, page, limit, total_pages: Math.max(1, Math.ceil(count.rows[0].total / limit)) };
}

async function remove(id) {
  const result = await pool.query('DELETE FROM audit_logs WHERE id = $1 RETURNING id', [id]);
  return result.rowCount > 0;
}

async function clearAll() {
  const result = await pool.query('DELETE FROM audit_logs');
  return result.rowCount || 0;
}

module.exports = { list, remove, clearAll };
