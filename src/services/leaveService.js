const pool = require('../config/database');
const sessionService = require('./sessionService');
const { writeAudit } = require('./auditService');

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

const leaveSelect = `SELECT lr.id, lr.student_id, lr.class_id, lr.start_date, lr.end_date, lr.reason,
  lr.status, lr.review_note, lr.reviewed_at, lr.created_at,
  CASE WHEN lr.attachment_data IS NULL THEN NULL ELSE CONCAT('/leave/',lr.id,'/attachment') END AS attachment_url,
  jsonb_build_object('id',s.id,'user_id',s.user_id,'student_code',s.student_id,'full_name',s.full_name,'email',s.email,'has_photo',EXISTS(SELECT 1 FROM student_photos sp WHERE sp.student_id=s.id),'has_avatar',EXISTS(SELECT 1 FROM users u WHERE u.id=s.user_id AND u.avatar_path IS NOT NULL AND u.avatar_path <> '')) AS student,
  CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object('id',c.id,'name',c.name,'subject',c.subject) END AS class
  FROM leave_requests lr JOIN students s ON s.id=lr.student_id LEFT JOIN classes c ON c.id=lr.class_id`;

async function list(user, { page = 1, limit = 20, status }) {
  const values = [];
  const conditions = [];
  if (user.role === 'student') {
    const student = await sessionService.studentForUser(user.id);
    values.push(student.id);
    conditions.push(`lr.student_id=$${values.length}`);
  } else if (user.role === 'teacher') {
    values.push(user.id);
    conditions.push(`(c.teacher_id=$${values.length})`);
  }
  if (status) { values.push(status); conditions.push(`lr.status=$${values.length}`); }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const count = await pool.query(`SELECT COUNT(*)::int AS total FROM leave_requests lr LEFT JOIN classes c ON c.id=lr.class_id ${where}`, values);
  values.push(limit, (page - 1) * limit);
  const result = await pool.query(`${leaveSelect} ${where} ORDER BY lr.created_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`, values);
  return { items: result.rows, total: count.rows[0].total, page, limit, total_pages: Math.max(1, Math.ceil(count.rows[0].total / limit)) };
}

async function create(user, input) {
  if (user.role !== 'student') fail('Only students can submit leave requests', 403);
  const student = await sessionService.studentForUser(user.id);
  if (input.end_date < input.start_date) fail('End date must be on or after the start date');
  const client = await pool.connect();
  let requestId;
  try {
    await client.query('BEGIN');
    if (input.class_id && !(await client.query('SELECT 1 FROM class_enrollments WHERE class_id=$1 AND student_id=$2', [input.class_id, student.id])).rowCount) {
      fail('You are not enrolled in this class', 403);
    }
    const inserted = await client.query(
      `INSERT INTO leave_requests (student_id, class_id, start_date, end_date, reason)
       VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [student.id, input.class_id || null, input.start_date, input.end_date, input.reason.trim()]
    );
    requestId = inserted.rows[0].id;
    const recipients = await client.query(
      `SELECT DISTINCT id FROM (
         SELECT id FROM users WHERE role = 'admin' AND is_active = TRUE
         UNION
         SELECT c.teacher_id AS id
         FROM classes c
         WHERE c.teacher_id IS NOT NULL
           AND c.archived_at IS NULL
           AND (
             ($1::bigint IS NOT NULL AND c.id = $1)
             OR ($1::bigint IS NULL AND EXISTS (
               SELECT 1 FROM class_enrollments ce WHERE ce.class_id = c.id AND ce.student_id = $2
             ))
           )
       ) r`,
      [input.class_id || null, student.id]
    );
    for (const recipient of recipients.rows) {
      await client.query(
        'INSERT INTO notifications (user_id,title,message) VALUES ($1,$2,$3)',
        [recipient.id, 'Leave request submitted', `${student.full_name} submitted a leave request (${input.start_date} to ${input.end_date}).`]
      );
    }
    await writeAudit(client, user.id, 'leave.created', 'leave_request', requestId, null, { class_id: input.class_id || null, start_date: input.start_date, end_date: input.end_date });
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return getForUser(user, requestId);
}

async function getForUser(user, id) {
  const values = [id];
  let restriction = '';
  if (user.role === 'student') {
    const student = await sessionService.studentForUser(user.id);
    values.push(student.id);
    restriction = ` AND lr.student_id=$${values.length}`;
  } else if (user.role === 'teacher') {
    values.push(user.id);
    restriction = ` AND c.teacher_id=$${values.length}`;
  }
  const result = await pool.query(`${leaveSelect} WHERE lr.id=$1${restriction}`, values);
  return result.rows[0] || null;
}

async function attachFile(user, id, file) {
  const item = await getForUser(user, id);
  if (!item) return false;
  if (user.role !== 'student' || item.status !== 'pending') fail('This leave attachment cannot be changed', 403);
  const data = file?.data;
  if (!Buffer.isBuffer(data) || data.length === 0 || data.length > 5 * 1024 * 1024) fail('Attachment must be between 1 byte and 5 MB');
  if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) fail('Attachment must be a PDF, JPG, or PNG file');
  const name = String(file.name || 'attachment').slice(0, 255);
  await pool.query('UPDATE leave_requests SET attachment_name=$1, attachment_type=$2, attachment_data=$3 WHERE id=$4', [name, file.type, data, id]);
  await writeAudit(pool, user.id, 'leave.attachment_added', 'leave_request', id);
  return true;
}

async function readAttachment(user, id) {
  const values = [id];
  let restriction = '';
  if (user.role === 'student') {
    const student = await sessionService.studentForUser(user.id);
    values.push(student.id);
    restriction = ` AND lr.student_id=$${values.length}`;
  } else if (user.role === 'teacher') {
    values.push(user.id);
    restriction = ` AND c.teacher_id=$${values.length}`;
  }
  const result = await pool.query(`SELECT lr.attachment_name,lr.attachment_type,lr.attachment_data FROM leave_requests lr LEFT JOIN classes c ON c.id=lr.class_id WHERE lr.id=$1${restriction}`, values);
  return result.rows[0] || null;
}

async function review(user, id, decision, reviewNote = '') {
  const current = await getForUser(user, id);
  if (!current) return null;
  if (!['admin', 'teacher'].includes(user.role)) fail('Staff permission is required', 403);
  if (user.role === 'teacher' && !current.class) fail('Only an administrator can review a request for all classes', 403);
  if (current.status !== 'pending') fail('This leave request has already been reviewed', 409);
  const status = decision === 'approve' ? 'approved' : 'rejected';
  const result = await pool.query(
    `UPDATE leave_requests SET status=$1, review_note=$2, reviewed_by=$3, reviewed_at=NOW()
     WHERE id=$4 AND status='pending' RETURNING id`,
    [status, reviewNote.trim() || null, user.id, id]
  );
  if (!result.rowCount) fail('This leave request has already been reviewed', 409);
  const owner = await pool.query('SELECT user_id FROM students WHERE id=$1', [current.student_id]);
  if (owner.rows[0]?.user_id) {
    await pool.query('INSERT INTO notifications (user_id,title,message) VALUES ($1,$2,$3)', [owner.rows[0].user_id, `Leave request ${status}`, reviewNote.trim() || `Your request was ${status}.`]);
  }
  await writeAudit(pool, user.id, `leave.${status}`, 'leave_request', id, { status: current.status }, { status, review_note: reviewNote.trim() || null });
  return getForUser(user, id);
}

async function remove(user, id) {
  const current = await getForUser(user, id);
  if (!current) return false;
  if (user.role === 'student' && current.status !== 'pending') fail('Only pending leave requests can be deleted by students', 403);
  if (!['admin', 'teacher', 'student'].includes(user.role)) fail('You do not have permission to delete this leave request', 403);
  await pool.query('DELETE FROM leave_requests WHERE id=$1', [id]);
  await writeAudit(pool, user.id, 'leave.deleted', 'leave_request', id);
  return true;
}

module.exports = { list, create, getForUser, attachFile, readAttachment, review, remove };
