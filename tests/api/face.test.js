'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { after } = require('node:test');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');
const { base, near, random, quality, enrollmentSamples } = require('./helpers/face');
const { seedIds, createClass, createSession } = require('./helpers/data');
const testPool = require('./helpers/database').createTestPool();

after(() => testPool.end());

async function register(adminToken, studentId, embedding = base()) {
  return api('POST', '/face/register', {
    token: adminToken,
    body: {
      student_id: studentId,
      consent: true,
      model: 'human-faceres',
      samples: enrollmentSamples(embedding)
    }
  });
}

async function removeFace(adminToken, studentId) {
  return api('DELETE', `/face/${studentId}`, { token: adminToken });
}

async function removePhoto(adminToken, studentId) {
  return api('DELETE', `/students/${studentId}/photo`, { token: adminToken });
}

function displayPhotoBase64(width = 128, height = 128) {
  const frame = Buffer.from([
    0xff, 0xc0, 0x00, 0x11, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00
  ]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), frame, Buffer.from([0xff, 0xd9])]).toString('base64');
}

async function createExtraStudent(classId, label = 'EXTRA') {
  const code = `TEST_FACE_${label}_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const inserted = await testPool.query(
    'INSERT INTO students (student_id,full_name) VALUES ($1,$2) RETURNING id',
    [code, `TEST Face ${label}`]
  );
  const id = Number(inserted.rows[0].id);
  await testPool.query('INSERT INTO class_enrollments (class_id,student_id) VALUES ($1,$2)', [classId, id]);
  return id;
}

function faceRequest(sessionId, embedding, mode = 'class') {
  return {
    session_id: sessionId,
    embedding: Array.from(embedding),
    model: 'human-faceres',
    liveness: { real: 0.99, live: 0.99 },
    mode
  };
}

async function startSession(session, teacherToken) {
  const started = await api('POST', `/sessions/${session.id}/start`, { token: teacherToken });
  assert.equal(started.status, 200, JSON.stringify(started.body));
}

async function closeSession(session, teacherToken) {
  if (session) await api('POST', `/sessions/${session.id}/close`, { token: teacherToken });
}

function assertNoEmbedding(value) {
  const json = JSON.stringify(value);
  assert.equal(json.includes('"embedding"'), false, json);
  assert.equal(json.includes('"embeddings"'), false, json);
}

test('face: admin can load the student roster and filter it by student ID', async () => {
  const admin = await login('admin');
  const { studentId } = await seedIds();
  const response = await api('GET', '/face/roster', {
    token: admin.token,
    query: { student_id: studentId, page: 1, limit: 25 }
  });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.total, 1);
  assert.equal(response.body.items.length, 1);
  assert.equal(Number(response.body.items[0].id), studentId);
  assertNoEmbedding(response.body);
});

test('face: requires consent, validates 1024 finite arrays, and hides enrolled embeddings', async () => {
  const admin = await login('admin');
  const student = await login('student');
  const { studentId } = await seedIds();
  await removeFace(admin.token, studentId);
  const noConsent = await api('POST', '/face/register', { token: student.token, body: {
    consent: false, model: 'human-faceres', samples: enrollmentSamples()
  } });
  assert.equal(noConsent.status, 400);

  const invalid = [
    Array(128).fill(0.1),
    { 0: 1, 1: 0 },
    Array.from({ length: 1024 }, (_, index) => index === 8 ? Number.NaN : 0)
  ];
  for (const embedding of invalid) {
    const samples = enrollmentSamples();
    samples[0] = { embedding, quality: quality() };
    const rejected = await api('POST', '/face/register', { token: student.token, body: {
      consent: true, model: 'human-faceres', samples
    } });
    assert.equal(rejected.status, 400, JSON.stringify(rejected.body));
  }

  const registered = await api('POST', '/face/register', { token: student.token, body: {
    consent: true, model: 'human-faceres', samples: [{ embedding: base(), quality: quality() }]
  } });
  assert.equal(registered.status, 201, JSON.stringify(registered.body));
  assert.equal(registered.body.registered, true);
  assert.equal(registered.body.sample_count, 1);
  assertNoEmbedding(registered.body);
  const status = await api('GET', '/face/status', { token: student.token });
  assert.equal(status.body.registered, true);
  assert.equal(status.body.sample_count, 1);
  assertNoEmbedding(status.body);
  await api('DELETE', '/face/me', { token: student.token });
});

test('face: stores only a consented small display photo, serves it after a fresh read, and removes it independently', async () => {
  const admin = await login('admin');
  const student = await login('student');
  const { studentId } = await seedIds();
  await removePhoto(admin.token, studentId);
  await testPool.query('UPDATE students SET photo_consent_at=NULL WHERE id=$1', [studentId]);
  const sample = { embedding: base(), quality: quality() };
  const photoBase64 = displayPhotoBase64();

  const noPhotoConsent = await api('POST', '/face/register', { token: admin.token, body: {
    student_id: studentId, consent: true, photo_consent: false, photo_base64: photoBase64,
    model: 'human-faceres', samples: [sample]
  } });
  assert.equal(noPhotoConsent.status, 201, JSON.stringify(noPhotoConsent.body));
  assert.equal((await api('GET', `/students/${studentId}/photo`, { token: admin.token })).status, 404);
  const consentAfterDecline = await testPool.query('SELECT photo_consent_at FROM students WHERE id=$1', [studentId]);
  assert.equal(consentAfterDecline.rows[0].photo_consent_at, null);

  const saved = await api('POST', '/face/register', { token: admin.token, body: {
    student_id: studentId, consent: true, photo_consent: true, photo_base64: photoBase64,
    model: 'human-faceres', samples: [sample]
  } });
  assert.equal(saved.status, 201, JSON.stringify(saved.body));
  const reloaded = await api('GET', `/students/${studentId}/photo`, { token: admin.token });
  assert.equal(reloaded.status, 200, JSON.stringify(reloaded.body));
  assert.match(reloaded.headers.get('cache-control') || '', /private.*no-store/i);
  assert.equal(reloaded.body.mime_type, 'image/jpeg');
  assert.equal(reloaded.body.photo_base64, photoBase64);
  const stored = await testPool.query(
    `SELECT octet_length(p.data) AS bytes,s.photo_consent_at
     FROM student_photos p JOIN students s ON s.id=p.student_id WHERE p.student_id=$1`, [studentId]);
  assert.equal(stored.rowCount, 1);
  assert.ok(Number(stored.rows[0].bytes) <= 50 * 1024);
  assert.ok(stored.rows[0].photo_consent_at);
  assert.equal((await api('GET', `/students/${studentId}/photo`, { token: student.token })).status, 200,
    'the linked student account can read its own saved display photo');
  assert.equal((await api('GET', `/students/${studentId}/photo`)).status, 401);
  const otherStudent = await testPool.query(
    'INSERT INTO students (student_id,full_name) VALUES ($1,$2) RETURNING id',
    [`TEST_PHOTO_OTHER_${Date.now()}`, 'TEST Photo Other Student']);
  assert.equal((await api('GET', `/students/${otherStudent.rows[0].id}/photo`, { token: student.token })).status, 403,
    'a student cannot read another student photo');
  const roster = await api('GET', '/face/roster', { token: admin.token, query: { student_id: studentId } });
  assert.equal(roster.body.items[0].has_photo, true);

  const removed = await removePhoto(admin.token, studentId);
  assert.equal(removed.status, 200);
  assert.equal((await api('GET', `/students/${studentId}/photo`, { token: admin.token })).status, 404);
  const faceStatus = await api('GET', '/face/status', { token: admin.token, query: { student_id: studentId } });
  assert.equal(faceStatus.body.registered, true, 'removing a display photo must keep face embeddings');
  const consentAfterRemoval = await testPool.query('SELECT photo_consent_at FROM students WHERE id=$1', [studentId]);
  assert.ok(consentAfterRemoval.rows[0].photo_consent_at, 'removing the photo leaves the consent record intact');
});

test('face: exact and similar embeddings check in, repeats are idempotent, and unrelated input saves nothing', async () => {
  const admin = await login('admin');
  const teacher = await login('teacher');
  const student = await login('student');
  const { classId, studentId } = await seedIds();
  await removeFace(admin.token, studentId);
  const enrolled = await register(admin.token, studentId);
  assert.equal(enrolled.status, 201, JSON.stringify(enrolled.body));

  const exactSession = await createSession(classId);
  let similarSession;
  let unknownSession;
  try {
    await startSession(exactSession, teacher.token);
    const exact = await api('POST', '/attendance/check-in/face', {
      token: student.token,
      body: faceRequest(exactSession.id, base(), 'self')
    });
    assert.equal(exact.status, 200, JSON.stringify(exact.body));
    assert.equal(exact.body.status, 'Present');
    assert.equal(exact.body.alreadyCheckedIn, false);
    assert.equal(Number(exact.body.student.id), studentId);
    assertNoEmbedding(exact.body);

    const duplicate = await api('POST', '/attendance/check-in/face', {
      token: student.token,
      body: faceRequest(exactSession.id, base(), 'self')
    });
    assert.equal(duplicate.status, 200, JSON.stringify(duplicate.body));
    assert.equal(duplicate.body.alreadyCheckedIn, true);
    assertNoEmbedding(duplicate.body);
    await closeSession(exactSession, teacher.token);

    similarSession = await createSession(classId);
    await startSession(similarSession, teacher.token);
    const similar = await api('POST', '/attendance/check-in/face', {
      token: student.token,
      body: faceRequest(similarSession.id, near(), 'self')
    });
    assert.equal(similar.status, 200, JSON.stringify(similar.body));
    assert.equal(similar.body.status, 'Present');
    assert.ok(similar.body.score > 0.9);
    await closeSession(similarSession, teacher.token);

    unknownSession = await createSession(classId);
    await startSession(unknownSession, teacher.token);
    const unknown = await api('POST', '/attendance/check-in/face', {
      token: student.token,
      body: faceRequest(unknownSession.id, random(), 'self')
    });
    assert.equal(unknown.status, 422, JSON.stringify(unknown.body));
    assert.equal(unknown.body.error.code, 'NO_MATCH');
    const saved = await testPool.query('SELECT COUNT(*)::int AS count FROM attendance WHERE session_id=$1 AND student_id=$2', [unknownSession.id, studentId]);
    assert.equal(saved.rows[0].count, 0);
  } finally {
    await closeSession(exactSession, teacher.token);
    await closeSession(similarSession, teacher.token);
    await closeSession(unknownSession, teacher.token);
    await removeFace(admin.token, studentId);
  }
});

test('face: class with no Human enrollment returns NO_ENROLLED_FACES and saves no attendance', async () => {
  const admin = await login('admin');
  const teacher = await login('teacher');
  const { classId, studentId } = await seedIds();
  await removeFace(admin.token, studentId);
  const session = await createSession(classId);
  try {
    await startSession(session, teacher.token);
    const response = await api('POST', '/attendance/check-in/face', {
      token: teacher.token,
      body: faceRequest(session.id, base(), 'class')
    });
    assert.equal(response.status, 422, JSON.stringify(response.body));
    assert.equal(response.body.error.code, 'NO_ENROLLED_FACES');
    const saved = await testPool.query(
      'SELECT COUNT(*)::int AS count FROM attendance WHERE session_id=$1 AND student_id=$2',
      [session.id, studentId]
    );
    assert.equal(saved.rows[0].count, 0);
  } finally {
    await closeSession(session, teacher.token);
    await removeFace(admin.token, studentId);
  }
});

test('face: teacher enrolls one class photo and kiosk check-in saves the matched student', async () => {
  const admin = await login('admin');
  const teacher = await login('teacher');
  const { classId, studentId } = await seedIds();
  await removeFace(admin.token, studentId);
  const session = await createSession(classId);
  try {
    const enrolled = await api('POST', '/face/register', {
      token: teacher.token,
      body: {
        student_id: studentId,
        consent: true,
        model: 'human-faceres',
        samples: [{ embedding: base(), quality: quality() }]
      }
    });
    assert.equal(enrolled.status, 201, JSON.stringify(enrolled.body));
    assert.equal(enrolled.body.sample_count, 1);

    await startSession(session, teacher.token);
    const checkIn = await api('POST', '/attendance/check-in/face', {
      token: teacher.token,
      body: faceRequest(session.id, base(), 'class')
    });
    assert.equal(checkIn.status, 200, JSON.stringify(checkIn.body));
    assert.equal(checkIn.body.status, 'Present');
    assert.equal(Number(checkIn.body.student.id), studentId);
    assert.equal(checkIn.body.alreadyCheckedIn, false);
    assertNoEmbedding(checkIn.body);

    const saved = await testPool.query(
      'SELECT status,method FROM attendance WHERE session_id=$1 AND student_id=$2',
      [session.id, studentId]
    );
    assert.equal(saved.rows[0]?.status, 'Present');
    assert.equal(saved.rows[0]?.method, 'face');
  } finally {
    await closeSession(session, teacher.token);
    await removeFace(admin.token, studentId);
  }
});

test('face: margin is ignored with one candidate and rejects an ambiguous two-candidate match', async () => {
  const admin = await login('admin');
  const teacher = await login('teacher');
  const { classId, studentId } = await seedIds();
  const secondStudentId = await createExtraStudent(classId, 'MARGIN');
  await removeFace(admin.token, studentId);
  await removeFace(admin.token, secondStudentId);
  await register(admin.token, studentId, base());

  let oneCandidateSession;
  let ambiguousSession;
  try {
    oneCandidateSession = await createSession(classId);
    await startSession(oneCandidateSession, teacher.token);
    const single = await api('POST', '/attendance/check-in/face', {
      token: teacher.token,
      body: faceRequest(oneCandidateSession.id, base(), 'class')
    });
    assert.equal(single.status, 200, JSON.stringify(single.body));
    assert.equal(single.body.alreadyCheckedIn, false);
    await closeSession(oneCandidateSession, teacher.token);

    await register(admin.token, secondStudentId, near(0.01));
    ambiguousSession = await createSession(classId);
    await startSession(ambiguousSession, teacher.token);
    const ambiguous = await api('POST', '/attendance/check-in/face', {
      token: teacher.token,
      body: faceRequest(ambiguousSession.id, base(), 'class')
    });
    assert.equal(ambiguous.status, 422, JSON.stringify(ambiguous.body));
    assert.equal(ambiguous.body.error.code, 'MATCH_AMBIGUOUS');
    const saved = await testPool.query('SELECT COUNT(*)::int AS count FROM attendance WHERE session_id=$1', [ambiguousSession.id]);
    assert.equal(saved.rows[0].count, 0);
  } finally {
    await closeSession(oneCandidateSession, teacher.token);
    await closeSession(ambiguousSession, teacher.token);
    await removeFace(admin.token, studentId);
    await removeFace(admin.token, secondStudentId);
  }
});

test('face: late check-in uses the session/database time and rejects a student outside the class', async () => {
  const admin = await login('admin');
  const teacher = await login('teacher');
  const student = await login('student');
  const { classId, studentId } = await seedIds();
  await removeFace(admin.token, studentId);
  await register(admin.token, studentId);
  const lateSession = await createSession(classId, { late_after_minutes: 0 });
  let unassignedSession;
  try {
    await startSession(lateSession, teacher.token);
    const late = await api('POST', '/attendance/check-in/face', {
      token: teacher.token,
      body: faceRequest(lateSession.id, base(), 'class')
    });
    assert.equal(late.status, 200, JSON.stringify(late.body));
    assert.equal(late.body.status, 'Late');
    await closeSession(lateSession, teacher.token);

    const unrelatedClass = await createClass();
    unassignedSession = await createSession(unrelatedClass.id);
    await startSession(unassignedSession, teacher.token);
    const rejected = await api('POST', '/attendance/check-in/face', {
      token: student.token,
      body: faceRequest(unassignedSession.id, base(), 'self')
    });
    assert.equal(rejected.status, 403, JSON.stringify(rejected.body));
    assert.equal(rejected.body.error.code, 'STUDENT_NOT_ENROLLED');
  } finally {
    await closeSession(lateSession, teacher.token);
    await closeSession(unassignedSession, teacher.token);
    await removeFace(admin.token, studentId);
  }
});

test('face: calibration returns same/different scores and never returns test embeddings', async () => {
  const admin = await login('admin');
  const { classId, studentId } = await seedIds();
  const secondStudentId = await createExtraStudent(classId, 'CALIBRATION');
  await removeFace(admin.token, studentId);
  await removeFace(admin.token, secondStudentId);
  await register(admin.token, studentId, base());
  await register(admin.token, secondStudentId, random());
  try {
    const response = await api('POST', '/face/calibrate', { token: admin.token, body: {
      class_id: classId,
      samples: [
        { student_id: studentId, embedding: near(0.01) },
        { student_id: secondStudentId, embedding: near(Math.PI / 2 + 0.01) }
      ]
    } });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.sample_count, 2);
    assert.equal(response.body.scores.length, 2);
    assert.equal(response.body.zero_false_match_threshold_found, true);
    assert.equal(response.body.false_matches, 0);
    assert.ok(response.body.suggested_threshold >= 0 && response.body.suggested_threshold <= 1);
    assert.ok(response.body.scores.every((score) => score.same_person_score > score.different_person_score));
    assertNoEmbedding(response.body);
  } finally {
    await removeFace(admin.token, studentId);
    await removeFace(admin.token, secondStudentId);
  }
});

test('face: manual confirm stores its method and audit event', async () => {
  const admin = await login('admin');
  const teacher = await login('teacher');
  const { classId, studentId } = await seedIds();
  const session = await createSession(classId);
  try {
    await startSession(session, teacher.token);
    const response = await api('POST', '/attendance/check-in/face/manual-confirm', {
      token: teacher.token,
      body: { session_id: session.id, student_id: studentId }
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.alreadyCheckedIn, false);
    const row = await testPool.query('SELECT method FROM attendance WHERE session_id=$1 AND student_id=$2', [session.id, studentId]);
    assert.equal(row.rows[0]?.method, 'face_manual_confirm');
    const audit = await testPool.query("SELECT COUNT(*)::int AS count FROM audit_logs WHERE action='attendance.face_manual_confirm' AND entity_id=(SELECT id::text FROM attendance WHERE session_id=$1 AND student_id=$2)", [session.id, studentId]);
    assert.equal(audit.rows[0].count, 1);
    const duplicate = await api('POST', '/attendance/check-in/face/manual-confirm', {
      token: teacher.token,
      body: { session_id: session.id, student_id: studentId }
    });
    assert.equal(duplicate.body.alreadyCheckedIn, true);
  } finally {
    await closeSession(session, teacher.token);
  }
});

test('face: AES-256-GCM round-trip preserves embeddings without exposing the key', () => {
  const faceCrypto = require('../../src/services/faceCrypto');
  const previousKey = process.env.FACE_ENCRYPTION_KEY;
  process.env.FACE_ENCRYPTION_KEY = Buffer.alloc(32, 19).toString('base64');
  try {
    const payload = [{ embedding: base(), quality: quality() }];
    const encrypted = faceCrypto.encryptJson(payload);
    assert.ok(Buffer.isBuffer(encrypted));
    assert.deepEqual(faceCrypto.decryptJson(encrypted), payload);
  } finally {
    if (previousKey === undefined) delete process.env.FACE_ENCRYPTION_KEY;
    else process.env.FACE_ENCRYPTION_KEY = previousKey;
  }
});
