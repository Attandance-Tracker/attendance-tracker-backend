const crypto = require('crypto');
const bcrypt = require('bcrypt');
const pool = require('../config/database');
const sessionService = require('./sessionService');
const classService = require('./classService');
const { writeAudit } = require('./auditService');
const faceCrypto = require('./faceCrypto');
const faceMatcher = require('./faceMatcher');
const studentPhotoService = require('./studentPhotoService');

const HUMAN_MODEL = faceMatcher.HUMAN_MODEL;
const HUMAN_DIMENSION = faceMatcher.HUMAN_DIMENSION;
// Human's FaceID example uses a 0.6 minimum confidence for both checks.
const MIN_REAL_SCORE = 0.6;
const MIN_LIVE_SCORE = 0.6;

function fail(message, status = 400, publicCode = null) {
  throw Object.assign(new Error(message), { status, ...(publicCode ? { publicCode } : {}) });
}

function faceLog(stage, detail = {}) {
  console.info('[FACE]', { stage, ...detail });
}

async function resolveStudent(user, requestedId) {
  if (!['admin', 'teacher'].includes(user.role) || !requestedId) fail('Staff permission and a student ID are required', 403);
  const result = user.role === 'teacher'
    ? await pool.query(
      `SELECT s.id,s.student_id,s.full_name FROM students s
       WHERE s.id=$1 AND EXISTS (
         SELECT 1 FROM class_enrollments ce JOIN classes c ON c.id=ce.class_id
         WHERE ce.student_id=s.id AND c.teacher_id=$2 AND c.archived_at IS NULL
       )`, [requestedId, user.id])
    : await pool.query('SELECT id,student_id,full_name FROM students WHERE id=$1', [requestedId]);
  if (!result.rowCount) fail('Student not found', 404);
  return result.rows[0];
}

async function status(user, requestedId) {
  if (!['admin', 'teacher'].includes(user.role)) fail('Student accounts cannot access face data. Use a class QR or attendance code to check in.', 403, 'FACE_STUDENT_DISABLED');
  const student = await resolveStudent(user, requestedId);
  const result = await pool.query(
    `SELECT fc.model,fc.dim,fc.sample_count,fc.quality,fc.consent_at,s.photo_consent_at,
            EXISTS(SELECT 1 FROM student_photos sp WHERE sp.student_id=s.id) AS has_photo
     FROM students s LEFT JOIN face_credentials fc ON fc.student_id=s.id WHERE s.id=$1`, [student.id]);
  const row = result.rows[0];
  const registered = Boolean(row && row.model === HUMAN_MODEL && Number(row.dim) === HUMAN_DIMENSION);
  const reEnrollRequired = Boolean(row && !registered);
  return {
    student_id: student.id,
    registered,
    status: registered ? 'enrolled' : reEnrollRequired ? 're-enroll-required' : 'pending',
    re_enroll_required: reEnrollRequired,
    sample_count: registered ? Number(row.sample_count) : 0,
    legacy_sample_count: reEnrollRequired ? Number(row.sample_count) : 0,
    model: registered ? row.model : null,
    dim: registered ? Number(row.dim) : null,
    quality: registered ? row.quality : null,
    consent_at: row?.consent_at || null,
    photo_consent_at: row?.photo_consent_at || null,
    has_photo: row?.has_photo === true
  };
}

async function summary(user) {
  if (user.role !== 'admin') fail('Administrator permission is required', 403);
  const result = await pool.query(
    `SELECT COUNT(s.id)::int AS total,
            COUNT(s.id) FILTER (WHERE u.is_active=TRUE)::int AS active,
            COUNT(fc.student_id) FILTER (WHERE fc.model=$1 AND fc.dim=$2)::int AS registered,
            COUNT(fc.student_id) FILTER (WHERE fc.student_id IS NOT NULL AND (fc.model<>$1 OR fc.dim<>$2))::int AS re_enroll_required,
            COALESCE(SUM(fc.sample_count) FILTER (WHERE fc.model=$1 AND fc.dim=$2),0)::int AS samples
     FROM students s
     LEFT JOIN users u ON u.id=s.user_id
     LEFT JOIN face_credentials fc ON fc.student_id=s.id
     WHERE (u.id IS NULL OR u.role='student')
       AND s.student_id NOT ILIKE 'TEACH-%'
       AND s.student_id NOT ILIKE 'STAFF-%'
       AND s.student_id NOT ILIKE 'TCH-%'
       AND NOT EXISTS (
         SELECT 1 FROM teachers t
         WHERE t.user_id = s.user_id
            OR (s.email IS NOT NULL AND LOWER(t.email) = LOWER(s.email))
       )`, [HUMAN_MODEL, HUMAN_DIMENSION]
  );
  const total = result.rows[0]?.total || 0;
  const registered = result.rows[0]?.registered || 0;
  const reEnrollRequired = result.rows[0]?.re_enroll_required || 0;
  return {
    total,
    active: result.rows[0]?.active || 0,
    consent_granted: registered,
    registered,
    pending: total - registered - reEnrollRequired,
    re_enroll_required: reEnrollRequired,
    samples: result.rows[0]?.samples || 0
  };
}

async function roster(user, { search, studentId, classId, isActive, faceStatus, page = 1, limit = 25 } = {}) {
  if (user.role !== 'admin') fail('Administrator permission is required', 403);
  // Face enrollment is for students. Some staff accounts may be linked to a
  // legacy student row, but must not appear in the student face roster.
  const conditions = [
    "(u.id IS NULL OR u.role='student')",
    "s.student_id NOT ILIKE 'TEACH-%'",
    "s.student_id NOT ILIKE 'STAFF-%'",
    "s.student_id NOT ILIKE 'TCH-%'",
    "NOT EXISTS (SELECT 1 FROM teachers t WHERE t.user_id = s.user_id OR (s.email IS NOT NULL AND LOWER(t.email) = LOWER(s.email)))"
  ];
  const values = [];
  if (studentId) {
    values.push(studentId);
    conditions.push(`s.id=$${values.length}`);
  }
  if (search) {
    const cleanSearch = String(search).trim().replace(/^@+/, '');
    values.push(`%${cleanSearch}%`);
    conditions.push(`(s.student_id ILIKE $${values.length}
      OR s.full_name ILIKE $${values.length}
      OR COALESCE(u.full_name, '') ILIKE $${values.length}
      OR COALESCE(s.email,'') ILIKE $${values.length}
      OR COALESCE(u.username,'') ILIKE $${values.length})`);
  }
  if (classId) {
    values.push(classId);
    conditions.push(`EXISTS (SELECT 1 FROM class_enrollments ce WHERE ce.class_id=$${values.length} AND ce.student_id=s.id)`);
  }
  if (isActive !== undefined && isActive !== '') {
    values.push(isActive === true || isActive === 'true');
    conditions.push(`COALESCE(u.is_active,FALSE)=$${values.length}`);
  }
  if (faceStatus === 'registered') conditions.push(`fc.model='${HUMAN_MODEL}' AND fc.dim=${HUMAN_DIMENSION}`);
  if (faceStatus === 'pending') conditions.push('fc.student_id IS NULL');
  if (faceStatus === 're-enroll-required') conditions.push(`fc.student_id IS NOT NULL AND (fc.model<>'${HUMAN_MODEL}' OR fc.dim<>${HUMAN_DIMENSION})`);
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const joins = 'FROM students s LEFT JOIN users u ON u.id=s.user_id LEFT JOIN face_credentials fc ON fc.student_id=s.id';
  const count = await pool.query(`SELECT COUNT(*)::int AS total ${joins} ${where}`, values);
  const total = count.rows[0]?.total || 0;
  const safeLimit = Math.max(1, Math.min(500, Number(limit) || 25));
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const queryValues = [...values, HUMAN_MODEL, HUMAN_DIMENSION, safeLimit, (safePage - 1) * safeLimit];
  const result = await pool.query(
    `SELECT s.id, s.student_id AS student_code, s.full_name, s.gender, s.email, s.phone, s.created_at,
            u.is_active,
            COALESCE((SELECT jsonb_agg(c.name ORDER BY c.name)
                      FROM class_enrollments ce JOIN classes c ON c.id=ce.class_id
                      WHERE ce.student_id=s.id AND c.archived_at IS NULL),'[]'::jsonb) AS class_names,
            (SELECT COUNT(*)::int FROM class_enrollments ce JOIN classes c ON c.id=ce.class_id
             WHERE ce.student_id=s.id AND c.archived_at IS NULL) AS class_count,
            COALESCE(fc.model=$${values.length + 1} AND fc.dim=$${values.length + 2},FALSE) AS registered,
            CASE WHEN fc.model=$${values.length + 1} AND fc.dim=$${values.length + 2} THEN fc.sample_count ELSE 0 END::int AS sample_count,
            CASE WHEN fc.student_id IS NOT NULL AND (fc.model<>$${values.length + 1} OR fc.dim<>$${values.length + 2}) THEN TRUE ELSE FALSE END AS re_enroll_required,
            CASE WHEN fc.model=$${values.length + 1} AND fc.dim=$${values.length + 2} THEN fc.quality ELSE NULL END AS quality,
            fc.consent_at,s.photo_consent_at,
            EXISTS(SELECT 1 FROM student_photos sp WHERE sp.student_id=s.id) AS has_photo
     ${joins} ${where}
     ORDER BY s.full_name, s.id LIMIT $${queryValues.length - 1} OFFSET $${queryValues.length}`,
    queryValues
  );
  return {
    items: result.rows,
    total,
    page: safePage,
    limit: safeLimit,
    total_pages: totalPages
  };
}

async function register(user, input) {
  if (!['admin', 'teacher'].includes(user.role)) fail('Student accounts cannot register face data. Use a class QR or attendance code to check in.', 403, 'FACE_STUDENT_DISABLED');
  if (input.consent !== true) fail('Consent is required before storing face data', 400);
  if (input.model !== HUMAN_MODEL) fail(`Unsupported face model. Expected ${HUMAN_MODEL}.`, 400, 'FACE_MODEL_UNSUPPORTED');
  if (!Array.isArray(input.samples) || input.samples.length < 1 || input.samples.length > 5) fail('Provide between one and five face samples');
  const samples = input.samples.map((sample, index) => {
    if (!sample || typeof sample !== 'object' || Array.isArray(sample)) fail(`Face sample ${index + 1} is invalid`);
    const embedding = faceMatcher.normalizeEmbedding(sample.embedding);
    if (!embedding) fail(`Face sample ${index + 1} must contain exactly ${HUMAN_DIMENSION} finite values`, 400, 'FACE_EMBEDDING_INVALID');
    if (!sample.quality || typeof sample.quality !== 'object' || Array.isArray(sample.quality)) {
      fail(`Face sample ${index + 1} quality must be an object`);
    }
    return { embedding, quality: sample.quality };
  });
  const student = await resolveStudent(user, input.student_id);
  const photoConsent = input.photo_consent === true;
  const photoData = photoConsent && input.photo_base64
    ? studentPhotoService.normalizePhotoBase64(input.photo_base64)
    : null;
  const encrypted = faceCrypto.encryptJson(samples);
  const descriptors = encrypted ? [] : samples.map((sample) => sample.embedding);
  const quality = samples.map((sample) => sample.quality);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO face_credentials (student_id,descriptors,consent_at,created_by,updated_at,model,dim,quality,sample_count,embedding_enc)
       VALUES ($1,$2::jsonb,NOW(),$3,NOW(),$4,$5,$6::jsonb,$7,$8)
       ON CONFLICT (student_id) DO UPDATE SET
         descriptors=EXCLUDED.descriptors,consent_at=NOW(),created_by=EXCLUDED.created_by,
         updated_at=NOW(),model=EXCLUDED.model,dim=EXCLUDED.dim,quality=EXCLUDED.quality,
         sample_count=EXCLUDED.sample_count,embedding_enc=EXCLUDED.embedding_enc`,
      [student.id, JSON.stringify(descriptors), user.id, HUMAN_MODEL, HUMAN_DIMENSION, JSON.stringify(quality), samples.length, encrypted]
    );
    if (photoConsent) {
      await client.query('UPDATE students SET photo_consent_at=NOW() WHERE id=$1', [student.id]);
      if (photoData) await studentPhotoService.savePhoto(client, student.id, photoData);
    }
    await writeAudit(client, user.id, 'face.registered', 'student', student.id, null, {
      model: HUMAN_MODEL, dimension: HUMAN_DIMENSION, sample_count: samples.length,
      encrypted: Boolean(encrypted), photo_saved: Boolean(photoData)
    });
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  faceMatcher.clearClassCache();
  return { student_id: student.id, registered: true, status: 'enrolled', model: HUMAN_MODEL, dim: HUMAN_DIMENSION, sample_count: samples.length };
}

async function calibrate(user, input) {
  if (user.role !== 'admin') fail('Administrator permission is required', 403);
  const classId = Number(input.class_id);
  if (!Number.isSafeInteger(classId) || classId < 1) fail('Class ID is invalid', 400, 'CLASS_ID_INVALID');
  if (!Array.isArray(input.samples) || input.samples.length < 2 || input.samples.length > 40) {
    fail('Add between two and forty labeled test photos', 400, 'CALIBRATION_SAMPLES_INVALID');
  }
  const candidates = await faceMatcher.getClassCandidates(classId);
  if (candidates.length < 2) fail('At least two enrolled students are needed to measure wrong matches.', 422, 'CALIBRATION_NEEDS_TWO_STUDENTS');
  const candidateById = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const testSamples = input.samples.map((sample, index) => {
    if (!sample || typeof sample !== 'object' || Array.isArray(sample)) fail(`Test photo ${index + 1} is invalid`);
    const studentId = Number(sample.student_id);
    if (!Number.isSafeInteger(studentId) || !candidateById.has(studentId)) {
      fail(`Test photo ${index + 1} must be labeled with an enrolled student in this class`, 400, 'CALIBRATION_STUDENT_INVALID');
    }
    const embedding = faceMatcher.normalizeEmbedding(sample.embedding);
    if (!embedding) fail(`Test photo ${index + 1} has an invalid Human embedding`, 400, 'FACE_EMBEDDING_INVALID');
    return { studentId, embedding };
  });
  if (new Set(testSamples.map((sample) => sample.studentId)).size < 2) {
    fail('Label test photos for at least two enrolled students so the test includes different people.', 400, 'CALIBRATION_NEEDS_DIFFERENT_PEOPLE');
  }

  const scores = testSamples.map(({ studentId, embedding }) => {
    const target = candidateById.get(studentId);
    const samePersonScore = Math.max(...target.embeddings.map((reference) => faceMatcher.cosineSimilarity(embedding, reference)));
    const otherCandidates = candidates.filter((candidate) => candidate.id !== studentId);
    const differentPersonScore = Math.max(...otherCandidates.flatMap((candidate) =>
      candidate.embeddings.map((reference) => faceMatcher.cosineSimilarity(embedding, reference))));
    return { student_id: studentId, same_person_score: samePersonScore, different_person_score: differentPersonScore };
  });
  const sameScores = scores.map((sample) => sample.same_person_score);
  const differentScores = scores.map((sample) => sample.different_person_score);
  const maximumDifferentScore = Math.max(...differentScores);
  const suggestedThreshold = Math.min(1, Math.max(0, maximumDifferentScore + 0.001));
  const falseMatches = differentScores.filter((score) => score >= suggestedThreshold).length;
  const retainedSameMatches = sameScores.filter((score) => score >= suggestedThreshold).length;
  faceLog('calibration.complete', {
    class_id: classId,
    test_photo_count: scores.length,
    same_score_count: sameScores.length,
    different_score_count: differentScores.length,
    suggested_threshold: suggestedThreshold,
    false_matches: falseMatches
  });
  return {
    class_id: classId,
    sample_count: scores.length,
    scores,
    same_scores: sameScores,
    different_scores: differentScores,
    suggested_threshold: Number(suggestedThreshold.toFixed(4)),
    false_matches: falseMatches,
    same_matches_retained: retainedSameMatches,
    same_matches_total: sameScores.length,
    zero_false_match_threshold_found: falseMatches === 0 && retainedSameMatches > 0
  };
}

async function remove(user, requestedId) {
  const student = await resolveStudent(user, requestedId);
  const result = await pool.query('DELETE FROM face_credentials WHERE student_id=$1 RETURNING student_id', [student.id]);
  faceMatcher.clearClassCache();
  if (result.rowCount) await writeAudit(pool, user.id, 'face.deleted', 'student', student.id);
  return { student_id: student.id, deleted: result.rowCount > 0 };
}

async function createChallenge(user, sessionId) {
  if (!['admin', 'teacher'].includes(user.role)) fail('Student accounts cannot use face check-in. Use a class QR or attendance code instead.', 403, 'FACE_STUDENT_DISABLED');
  const sessionResult = await pool.query('SELECT id,class_id,status,end_time,methods_enabled,end_time > NOW() AS is_before_end FROM attendance_sessions WHERE id=$1', [sessionId]);
  const session = sessionResult.rows[0];
  if (!session || session.status !== 'open' || !session.is_before_end || !session.methods_enabled.includes('face')) fail('Select an open face-enabled session first', 409);
  if (!(await classService.canManageClass(user, session.class_id))) {
    fail('You do not have permission to use face check-in for this session', 403);
  }
  const challenge = ['blink', 'turn_left', 'turn_right'][crypto.randomInt(0, 3)];
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const inserted = await pool.query(
    `INSERT INTO face_challenges (token_hash,user_id,session_id,challenge,expires_at)
     VALUES ($1,$2,$3,$4,NOW()+INTERVAL '30 seconds') RETURNING expires_at`,
    [tokenHash, user.id, sessionId, challenge]
  );
  const expiresAt = inserted.rows[0].expires_at;
  faceLog('challenge.issued', { user_id: user.id, session_id: sessionId, challenge });
  return { challenge, challenge_token: token, expires_at: new Date(expiresAt).toISOString() };
}

async function checkIn(user, input) {
  faceLog('check-in.started', {
    user_id: user.id,
    role: user.role,
    session_id: input.session_id ?? null,
    mode: input.mode ?? null,
    model: input.model ?? null,
    embedding_length: Array.isArray(input.embedding) ? input.embedding.length : null
  });
  try {
    const result = await performCheckIn(user, input);
    faceLog('check-in.saved', {
      user_id: user.id,
      session_id: input.session_id,
      student_id: result.student.id,
      status: result.status,
      score: Number(result.score.toFixed(4)),
      already_checked_in: result.alreadyCheckedIn
    });
    return result;
  } catch (error) {
    faceLog('check-in.failed', {
      user_id: user.id,
      session_id: input.session_id ?? null,
      mode: input.mode ?? null,
      status: error.status || null,
      code: error.publicCode || error.code || null,
      message: error.message
    });
    throw error;
  }
}

async function performCheckIn(user, input) {
  if (!['admin', 'teacher'].includes(user.role)) fail('Student accounts cannot use face check-in. Use a class QR or attendance code instead.', 403, 'FACE_STUDENT_DISABLED');
  const sessionId = Number(input.session_id);
  if (!Number.isSafeInteger(sessionId) || sessionId < 1) fail('Session ID is invalid', 400, 'SESSION_ID_INVALID');
  if (input.model !== HUMAN_MODEL) fail(`Unsupported face model. Expected ${HUMAN_MODEL}.`, 400, 'FACE_MODEL_UNSUPPORTED');
  const embedding = faceMatcher.normalizeEmbedding(input.embedding);
  if (!embedding) fail(`The face embedding must contain exactly ${HUMAN_DIMENSION} finite values`, 400, 'FACE_EMBEDDING_INVALID');
  const liveness = input.liveness;
  if (!liveness || typeof liveness !== 'object' || Array.isArray(liveness) ||
      !Number.isFinite(liveness.real) || !Number.isFinite(liveness.live) ||
      liveness.real < 0 || liveness.real > 1 || liveness.live < 0 || liveness.live > 1) {
    fail('Valid anti-spoof and liveness scores are required', 400, 'LIVENESS_INVALID');
  }
  if (liveness.real < MIN_REAL_SCORE || liveness.live < MIN_LIVE_SCORE) {
    fail('The live face check did not pass. Face the camera and try again.', 403, 'LIVENESS_FAILED');
  }

  const sessionResult = await pool.query(
    `SELECT id,class_id,status,start_time,end_time,late_after_minutes,methods_enabled,
            NOW() >= start_time AS is_after_start,
            NOW() <= end_time AS is_before_end,
            NOW() > start_time + (late_after_minutes * INTERVAL '1 minute') AS is_late
     FROM attendance_sessions WHERE id=$1`, [sessionId]);
  const session = sessionResult.rows[0];
  if (!session) fail('Attendance session not found', 404);
  if (session.status !== 'open') fail('This attendance session is not open', 409, 'SESSION_NOT_OPEN');
  if (!session.is_after_start) fail('Face check-in is not open yet. Wait until the session start time.', 409, 'SESSION_NOT_STARTED');
  if (!session.methods_enabled.includes('face')) fail('Face check-in is disabled for this session', 403, 'FACE_METHOD_DISABLED');

  if (input.mode !== 'class') fail('Student accounts cannot use face check-in. Use a class QR or attendance code instead.', 403, 'FACE_STUDENT_DISABLED');
  if (!(await classService.canManageClass(user, session.class_id))) fail('Staff permission is required for class face check-in', 403);
  const candidates = await faceMatcher.getClassCandidates(session.class_id);
  if (!candidates.length) fail('No enrolled Human face data is available for this student or class. Re-enroll the student.', 422, 'NO_ENROLLED_FACES');

  const config = await pool.query('SELECT face_match_threshold,face_match_margin FROM school_settings WHERE singleton=TRUE');
  const threshold = Number(config.rows[0]?.face_match_threshold ?? 0.45);
  const margin = Number(config.rows[0]?.face_match_margin ?? 0.05);
  if (!Number.isFinite(threshold) || !Number.isFinite(margin)) fail('Face matching settings are invalid', 503, 'FACE_SETTINGS_INVALID');
  const match = faceMatcher.matchEmbedding(embedding, candidates, { threshold, margin });
  faceLog('check-in.match', {
    session_id: input.session_id,
    mode: input.mode,
    candidate_count: candidates.length,
    matched: match.matched,
    best_score: Number.isFinite(match.bestScore) ? Number(match.bestScore.toFixed(4)) : null,
    second_best_score: Number.isFinite(match.secondBestScore) ? Number(match.secondBestScore.toFixed(4)) : null,
    threshold,
    margin
  });
  if (!session.is_before_end && !match.matched) {
    fail('The attendance session has ended. Start a new session to record attendance.', 409, 'SESSION_OUTSIDE_TIME_WINDOW');
  }
  if (!match.matched) {
    if (match.reason === 'AMBIGUOUS_MATCH') fail('The face match is ambiguous. Move closer and try again.', 422, 'MATCH_AMBIGUOUS');
    fail('No enrolled face matched this session', 422, match.reason === 'NO_ENROLLED_FACES' ? 'NO_ENROLLED_FACES' : 'NO_MATCH');
  }

  const metadata = {
    model: HUMAN_MODEL,
    liveness: { real: liveness.real, live: liveness.live },
    mode: input.mode,
    score: match.bestScore
  };
  const location = { latitude: input.latitude, longitude: input.longitude };
  const result = await sessionService.storeCheckin(sessionId, match.candidate.id, 'face', user.id, location, metadata);
  return {
    student: { id: Number(match.candidate.id), full_name: match.candidate.full_name, student_code: match.candidate.student_code, has_photo: match.candidate.has_photo === true },
    status: result.record.status,
    checked_in_at: result.record.checked_in_at || result.record.created_at,
    score: match.bestScore,
    alreadyCheckedIn: result.alreadyCheckedIn
  };
}

async function verifyKioskPin(user, pin) {
  if (!['admin', 'teacher'].includes(user.role)) fail('Staff permission is required', 403);
  const configuredHash = process.env.KIOSK_EXIT_PIN_HASH;
  if (!configuredHash) fail('The kiosk exit PIN is not configured on the backend', 503);
  const attempts = await pool.query("SELECT locked_until FROM checkin_attempts WHERE user_id=$1 AND action='kiosk-pin'", [user.id]);
  if (attempts.rows[0]?.locked_until && new Date(attempts.rows[0].locked_until) > new Date()) fail('Too many incorrect PIN attempts. Try again later.', 429);
  if (configuredHash.startsWith('$2') && await bcrypt.compare(String(pin), configuredHash)) {
    await pool.query("DELETE FROM checkin_attempts WHERE user_id=$1 AND action='kiosk-pin'", [user.id]);
    return true;
  }
  if (!configuredHash.startsWith('$2') && configuredHash.length >= 32) {
    const supplied = crypto.createHash('sha256').update(String(pin)).digest();
    const expected = Buffer.from(configuredHash, 'hex');
    if (expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied)) {
      await pool.query("DELETE FROM checkin_attempts WHERE user_id=$1 AND action='kiosk-pin'", [user.id]);
      return true;
    }
  }
  await pool.query(
    `INSERT INTO checkin_attempts (user_id,action,attempts,locked_until,updated_at) VALUES ($1,'kiosk-pin',1,NULL,NOW())
     ON CONFLICT (user_id,action) DO UPDATE SET
       attempts=CASE WHEN checkin_attempts.locked_until IS NOT NULL AND checkin_attempts.locked_until<=NOW() THEN 1 ELSE checkin_attempts.attempts+1 END,
       locked_until=CASE WHEN (CASE WHEN checkin_attempts.locked_until IS NOT NULL AND checkin_attempts.locked_until<=NOW() THEN 1 ELSE checkin_attempts.attempts+1 END)>=5 THEN NOW()+INTERVAL '15 minutes' ELSE NULL END,
       updated_at=NOW()`, [user.id]);
  fail('The kiosk exit PIN is incorrect', 401);
}

module.exports = { status, summary, roster, register, calibrate, remove, createChallenge, checkIn, verifyKioskPin };
