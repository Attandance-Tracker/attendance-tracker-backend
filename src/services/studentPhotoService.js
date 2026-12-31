'use strict';

const pool = require('../config/database');
const studentService = require('./studentService');
const { writeAudit } = require('./auditService');

const MAX_PHOTO_BYTES = 50 * 1024;
const MAX_PHOTO_EDGE = 256;
const JPEG_START = Buffer.from([0xff, 0xd8, 0xff]);
const START_OF_FRAME_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf
]);

function fail(message, status = 400, code = null) {
  throw Object.assign(new Error(message), { status, ...(code ? { publicCode: code } : {}) });
}

function jpegDimensions(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4 || !buffer.subarray(0, 3).equals(JPEG_START)) return null;
  let offset = 2;
  while (offset < buffer.length) {
    while (offset < buffer.length && buffer[offset] !== 0xff) offset += 1;
    while (offset < buffer.length && buffer[offset] === 0xff) offset += 1;
    if (offset >= buffer.length) return null;
    const marker = buffer[offset++];
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > buffer.length) return null;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) return null;
    if (START_OF_FRAME_MARKERS.has(marker)) {
      if (segmentLength < 7) return null;
      return {
        height: buffer.readUInt16BE(offset + 3),
        width: buffer.readUInt16BE(offset + 5)
      };
    }
    offset += segmentLength;
  }
  return null;
}

function normalizePhotoBase64(value) {
  if (typeof value !== 'string' || !value) {
    fail('The student display photo must be a JPEG thumbnail no larger than 50 KB.', 400, 'STUDENT_PHOTO_INVALID');
  }
  const encoded = value.startsWith('data:image/jpeg;base64,') ? value.slice('data:image/jpeg;base64,'.length) : value;
  if (encoded.length > Math.ceil(MAX_PHOTO_BYTES * 4 / 3) + 4) {
    fail('The student display photo must be a JPEG thumbnail no larger than 50 KB.', 400, 'STUDENT_PHOTO_INVALID');
  }
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) {
    fail('The student display photo must be a valid JPEG thumbnail.', 400, 'STUDENT_PHOTO_INVALID');
  }
  const data = Buffer.from(encoded, 'base64');
  if (!data.length || data.length > MAX_PHOTO_BYTES || !data.subarray(0, 3).equals(JPEG_START)) {
    fail('The student display photo must be a JPEG thumbnail no larger than 50 KB.', 400, 'STUDENT_PHOTO_INVALID');
  }
  const dimensions = jpegDimensions(data);
  if (!dimensions || dimensions.width < 1 || dimensions.height < 1 ||
      dimensions.width > MAX_PHOTO_EDGE || dimensions.height > MAX_PHOTO_EDGE) {
    fail('The student display photo must be resized to 256 by 256 pixels or smaller.', 400, 'STUDENT_PHOTO_DIMENSIONS_INVALID');
  }
  return data;
}

async function canAccessStudent(user, studentId) {
  if (user.role === 'admin') {
    const result = await pool.query('SELECT id FROM students WHERE id=$1', [studentId]);
    if (!result.rowCount) fail('Student not found', 404, 'STUDENT_NOT_FOUND');
    return;
  }
  if (user.role === 'teacher') {
    if (!(await studentService.teacherCanViewStudent(user.id, studentId))) fail('You do not have permission to access this student photo', 403, 'FORBIDDEN');
    return;
  }
  if (user.role === 'student') {
    const own = await studentService.listStudents({ userId: user.id, limit: 1 });
    if (Number(own.items[0]?.id) !== Number(studentId)) fail('You can only access your own student photo', 403, 'FORBIDDEN');
    return;
  }
  fail('You do not have permission to access student photos', 403, 'FORBIDDEN');
}

async function savePhoto(client, studentId, data) {
  await client.query(
    `INSERT INTO student_photos (student_id,mime_type,data,created_at)
     VALUES ($1,'image/jpeg',$2,NOW())
     ON CONFLICT (student_id) DO UPDATE SET mime_type=EXCLUDED.mime_type,data=EXCLUDED.data,created_at=NOW()`,
    [studentId, data]
  );
}

async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function read(user, studentId) {
  await canAccessStudent(user, studentId);
  const result = await pool.query(
    'SELECT mime_type,data,created_at FROM student_photos WHERE student_id=$1', [studentId]
  );
  const photo = result.rows[0];
  if (!photo) fail('Student photo not found', 404, 'STUDENT_PHOTO_NOT_FOUND');
  return { mime_type: photo.mime_type, photo_base64: photo.data.toString('base64'), created_at: photo.created_at };
}

async function update(user, studentId, photoBase64) {
  await canAccessStudent(user, studentId);
  const data = normalizePhotoBase64(photoBase64);
  return withTransaction(async (client) => {
    await client.query('UPDATE students SET photo_consent_at=NOW() WHERE id=$1', [studentId]);
    await savePhoto(client, studentId, data);
    await writeAudit(client, user.id, 'student.photo.updated', 'student', studentId, null, { mime_type: 'image/jpeg', byte_length: data.length });
    return { student_id: Number(studentId), has_photo: true };
  });
}

async function remove(user, studentId) {
  await canAccessStudent(user, studentId);
  return withTransaction(async (client) => {
    const result = await client.query('DELETE FROM student_photos WHERE student_id=$1 RETURNING student_id', [studentId]);
    if (result.rowCount) await writeAudit(client, user.id, 'student.photo.removed', 'student', studentId);
    return { student_id: Number(studentId), removed: result.rowCount > 0 };
  });
}

module.exports = {
  MAX_PHOTO_BYTES,
  MAX_PHOTO_EDGE,
  normalizePhotoBase64,
  canAccessStudent,
  savePhoto,
  read,
  update,
  remove
};
