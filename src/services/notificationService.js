const pool = require('../config/database');

async function list(userId, { page = 1, limit = 30 }) {
  const [count, unread, result] = await Promise.all([
    pool.query('SELECT COUNT(*)::int AS total FROM notifications WHERE user_id=$1', [userId]),
    pool.query('SELECT COUNT(*)::int AS unread_count FROM notifications WHERE user_id=$1 AND read_at IS NULL', [userId]),
    pool.query(
      `SELECT id,title,message AS body,read_at IS NOT NULL AS is_read,created_at
       FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      [userId, limit, (page - 1) * limit])
  ]);
  return { items: result.rows, unread_count: unread.rows[0].unread_count, total: count.rows[0].total, page, limit, total_pages: Math.max(1, Math.ceil(count.rows[0].total / limit)) };
}

async function markRead(userId, id) {
  const result = await pool.query('UPDATE notifications SET read_at=COALESCE(read_at,NOW()) WHERE id=$1 AND user_id=$2 RETURNING id', [id, userId]);
  return result.rowCount > 0;
}

async function markAllRead(userId) {
  const result = await pool.query('UPDATE notifications SET read_at=NOW() WHERE user_id=$1 AND read_at IS NULL', [userId]);
  return result.rowCount;
}

async function remove(userId, id) {
  const result = await pool.query('DELETE FROM notifications WHERE id=$1 AND user_id=$2 RETURNING id', [id, userId]);
  return result.rowCount > 0;
}

module.exports = { list, markRead, markAllRead, remove };
