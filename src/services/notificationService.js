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

async function removeAll(userId) {
  const result = await pool.query('DELETE FROM notifications WHERE user_id=$1', [userId]);
  return result.rowCount || 0;
}

async function notifyUsers(userIds, title, message) {
  const uniqueIds = [...new Set((userIds || []).map(Number).filter((id) => Number.isInteger(id) && id > 0))];
  if (!uniqueIds.length || !title || !message) return 0;
  try {
    const result = await pool.query(
      `INSERT INTO notifications (user_id, title, message)
       SELECT u.id, $2, $3
       FROM users u
       WHERE u.id = ANY($1::bigint[]) AND u.is_active = TRUE`,
      [uniqueIds, String(title).slice(0, 160), String(message).slice(0, 1000)]
    );
    return result.rowCount || 0;
  } catch (error) {
    console.warn('Notification dispatch failed:', error.message);
    return 0;
  }
}

async function notifyClassStudents(classId, title, message) {
  if (!classId) return 0;
  try {
    const rows = await pool.query(
      `SELECT DISTINCT s.user_id
       FROM class_enrollments ce
       JOIN students s ON s.id = ce.student_id
       WHERE ce.class_id = $1 AND s.user_id IS NOT NULL`,
      [classId]
    );
    return notifyUsers(rows.rows.map((r) => r.user_id), title, message);
  } catch (error) {
    console.warn('Class student notification failed:', error.message);
    return 0;
  }
}

module.exports = { list, markRead, markAllRead, remove, removeAll, notifyUsers, notifyClassStudents };
