const pool = require('../config/database');
const asyncHandler = require('../utils/asyncHandler');
const { toCsv } = require('../utils/csv');
const sessionService = require('../services/sessionService');

function dateBounds(query) {
  if (query.date) return [query.date, query.date];
  const from = query.from || '0001-01-01';
  const to = query.to || '9999-12-31';
  return [from, to];
}

exports.summary = asyncHandler(async (req, res) => {
  const [from, to] = dateBounds(req.query);
  const teacherId = req.user.role === 'teacher' ? req.user.id : null;
  const result = await pool.query(
    `SELECT s.id, s.student_id, s.full_name, s.gender,
            COALESCE((
              SELECT string_agg(DISTINCT c.name, ', ' ORDER BY c.name)
              FROM class_enrollments ce
              JOIN classes c ON c.id=ce.class_id AND c.archived_at IS NULL
              WHERE ce.student_id=s.id AND ($3::bigint IS NULL OR c.teacher_id=$3)
            ), '') AS class_names,
            COALESCE((
              SELECT array_agg(DISTINCT COALESCE(a2.method, 'manual') ORDER BY COALESCE(a2.method, 'manual'))
              FROM attendance a2
              WHERE a2.student_id=s.id
                AND a2.attendance_date BETWEEN $1::date AND $2::date
                AND ($3::bigint IS NULL OR EXISTS (
                  SELECT 1 FROM attendance_sessions ats2
                  JOIN classes ac2 ON ac2.id=ats2.class_id
                  WHERE ats2.id=a2.session_id AND ac2.teacher_id=$3
                ) OR ($3::bigint IS NOT NULL AND a2.session_id IS NULL AND EXISTS (
                  SELECT 1 FROM class_enrollments ce2
                  JOIN classes ac2 ON ac2.id=ce2.class_id
                  WHERE ce2.student_id=s.id AND ac2.teacher_id=$3 AND ac2.archived_at IS NULL
                )))
            ), ARRAY[]::varchar[]) AS attendance_methods,
            COUNT(a.id)::int AS total,
            COUNT(a.id) FILTER (WHERE a.status = 'Present')::int AS present,
            COUNT(a.id) FILTER (WHERE a.status = 'Absent')::int AS absent,
            COUNT(a.id) FILTER (WHERE a.status = 'Late')::int AS late,
            COUNT(a.id) FILTER (WHERE a.status = 'Excused')::int AS excused,
            CASE WHEN COUNT(a.id) - COUNT(a.id) FILTER (WHERE a.status = 'Excused') <= 0 THEN 0
                 ELSE ROUND(100.0 * COUNT(a.id) FILTER (WHERE a.status IN ('Present', 'Late')) /
                   (COUNT(a.id) - COUNT(a.id) FILTER (WHERE a.status = 'Excused')), 2)::float8
            END AS attendance_rate
     FROM students s
     LEFT JOIN users u ON u.id = s.user_id
     LEFT JOIN attendance a ON a.student_id = s.id
       AND a.attendance_date BETWEEN $1::date AND $2::date
       AND ($3::bigint IS NULL OR EXISTS (SELECT 1 FROM attendance_sessions ats JOIN classes ac ON ac.id=ats.class_id WHERE ats.id=a.session_id AND ac.teacher_id=$3)
         OR (a.session_id IS NULL AND EXISTS (SELECT 1 FROM class_enrollments ce2 JOIN classes ac2 ON ac2.id=ce2.class_id WHERE ce2.student_id=a.student_id AND ac2.teacher_id=$3 AND ac2.archived_at IS NULL)))
     WHERE (u.id IS NULL OR u.role = 'student')
       AND s.student_id NOT ILIKE 'TEACH-%'
       AND s.student_id NOT ILIKE 'STAFF-%'
       AND s.student_id NOT ILIKE 'TCH-%'
       AND NOT EXISTS (
         SELECT 1 FROM teachers t
         WHERE t.user_id = s.user_id
            OR (s.email IS NOT NULL AND LOWER(t.email) = LOWER(s.email))
       )
       AND ($3::bigint IS NULL OR EXISTS (SELECT 1 FROM class_enrollments ce JOIN classes c ON c.id=ce.class_id WHERE ce.student_id=s.id AND c.teacher_id=$3 AND c.archived_at IS NULL))
     GROUP BY s.id
     ORDER BY s.full_name`,
    [from, to, teacherId]
  );
  const totals = result.rows.reduce((aggregate, row) => ({
    total_records: aggregate.total_records + row.total,
    present: aggregate.present + row.present,
    absent: aggregate.absent + row.absent,
    late: aggregate.late + row.late,
    excused: aggregate.excused + row.excused
  }), { total_records: 0, present: 0, absent: 0, late: 0, excused: 0 });
  const eligible = totals.total_records - totals.excused;
  totals.attendance_rate = eligible > 0
    ? Number((((totals.present + totals.late) / eligible) * 100).toFixed(2))
    : null;

  return res.json({ from: req.query.from || null, to: req.query.to || null, totals, students: result.rows });
});

exports.student = asyncHandler(async (req, res) => {
  const [from, to] = dateBounds(req.query);
  const studentResult = await pool.query(
    `SELECT id, student_id, full_name, gender, email, phone
     FROM students WHERE id = $1`,
    [req.params.id]
  );
  const student = studentResult.rows[0];
  if (!student) return res.status(404).json({ error: 'Student not found' });
  const teacherId = req.user.role === 'teacher' ? req.user.id : null;
  if (teacherId) {
    const allowed = await pool.query('SELECT 1 FROM class_enrollments ce JOIN classes c ON c.id=ce.class_id WHERE ce.student_id=$1 AND c.teacher_id=$2 AND c.archived_at IS NULL LIMIT 1', [student.id, teacherId]);
    if (!allowed.rowCount) return res.status(403).json({ error: 'You do not have permission to view this report' });
  }

  const result = await pool.query(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE status = 'Present')::int AS present,
            COUNT(*) FILTER (WHERE status = 'Absent')::int AS absent,
            COUNT(*) FILTER (WHERE status = 'Late')::int AS late,
            COUNT(*) FILTER (WHERE status = 'Excused')::int AS excused,
            CASE WHEN COUNT(*) - COUNT(*) FILTER (WHERE status = 'Excused') <= 0 THEN 0
                 ELSE ROUND(100.0 * COUNT(*) FILTER (WHERE status IN ('Present', 'Late')) /
                   (COUNT(*) - COUNT(*) FILTER (WHERE status = 'Excused')), 2)::float8
            END AS attendance_rate
     FROM attendance
     WHERE student_id = $1 AND attendance_date BETWEEN $2::date AND $3::date
       AND ($4::bigint IS NULL
         OR EXISTS (SELECT 1 FROM attendance_sessions ats JOIN classes c ON c.id=ats.class_id WHERE ats.id=attendance.session_id AND c.teacher_id=$4)
         OR (attendance.session_id IS NULL AND EXISTS (
           SELECT 1 FROM class_enrollments ce JOIN classes c ON c.id=ce.class_id
           WHERE ce.student_id=attendance.student_id AND c.teacher_id=$4 AND c.archived_at IS NULL
         )))`,
    [student.id, from, to, teacherId]
  );
  const history = await pool.query(
    `SELECT a.id, to_char(a.attendance_date, 'YYYY-MM-DD') AS attendance_date,
            a.status, COALESCE(a.method, 'manual') AS method,
            COALESCE(c.name, (
              SELECT string_agg(DISTINCT fallback_class.name, ', ' ORDER BY fallback_class.name)
              FROM class_enrollments fallback_enrollment
              JOIN classes fallback_class ON fallback_class.id=fallback_enrollment.class_id
              WHERE fallback_enrollment.student_id=a.student_id
                AND fallback_class.archived_at IS NULL
                AND ($4::bigint IS NULL OR fallback_class.teacher_id=$4)
            )) AS class_name
     FROM attendance a
     LEFT JOIN attendance_sessions ats ON ats.id=a.session_id
     LEFT JOIN classes c ON c.id=ats.class_id
     WHERE a.student_id = $1 AND a.attendance_date BETWEEN $2::date AND $3::date
       AND ($4::bigint IS NULL OR c.teacher_id=$4 OR (a.session_id IS NULL AND EXISTS (
         SELECT 1 FROM class_enrollments ce
         JOIN classes teacher_class ON teacher_class.id=ce.class_id
         WHERE ce.student_id=a.student_id AND teacher_class.teacher_id=$4 AND teacher_class.archived_at IS NULL
       )))
     ORDER BY a.attendance_date DESC, a.id DESC`,
    [student.id, from, to, teacherId]
  );

  return res.json({
    student,
    from: req.query.from || null,
    to: req.query.to || null,
    summary: result.rows[0],
    history: history.rows
  });
});

exports.studentDashboard = asyncHandler(async (req, res) => {
  if (req.user.role !== 'student') return res.status(403).json({ error: 'Student permission is required' });
  const student = await sessionService.studentForUser(req.user.id);
  const [summaryResult, classesResult, heatmapResult, settingsResult, sessionsResult] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status='Present')::int AS present,
        COUNT(*) FILTER (WHERE status='Late')::int AS late,
        COUNT(*) FILTER (WHERE status='Absent')::int AS absent,
        COUNT(*) FILTER (WHERE status='Excused')::int AS excused,
        CASE WHEN COUNT(*)-COUNT(*) FILTER (WHERE status='Excused')<=0 THEN NULL
          ELSE ROUND(100.0*COUNT(*) FILTER (WHERE status IN ('Present','Late'))/
            (COUNT(*)-COUNT(*) FILTER (WHERE status='Excused')),2)::float8 END AS rate
       FROM attendance WHERE student_id=$1`, [student.id]),
    pool.query(
      `SELECT c.id, c.name, c.subject,
        COUNT(a.id)::int AS total,
        COUNT(a.id) FILTER (WHERE a.status='Present')::int AS present,
        COUNT(a.id) FILTER (WHERE a.status='Late')::int AS late,
        COUNT(a.id) FILTER (WHERE a.status='Absent')::int AS absent,
        COUNT(a.id) FILTER (WHERE a.status='Excused')::int AS excused,
        CASE WHEN COUNT(a.id)-COUNT(a.id) FILTER (WHERE a.status='Excused')<=0 THEN NULL
          ELSE ROUND(100.0*COUNT(a.id) FILTER (WHERE a.status IN ('Present','Late'))/
            (COUNT(a.id)-COUNT(a.id) FILTER (WHERE a.status='Excused')),2)::float8 END AS rate
       FROM class_enrollments ce JOIN classes c ON c.id=ce.class_id
       LEFT JOIN attendance a ON a.student_id=ce.student_id AND a.session_id IN (SELECT id FROM attendance_sessions WHERE class_id=c.id)
       WHERE ce.student_id=$1 AND c.archived_at IS NULL GROUP BY c.id ORDER BY c.name`, [student.id]),
    pool.query(
      `SELECT attendance_date AS date,
        CASE WHEN BOOL_OR(status='Present') THEN 'P' WHEN BOOL_OR(status='Late') THEN 'T' WHEN BOOL_OR(status='Absent') THEN 'U' WHEN BOOL_OR(status='Excused') THEN 'E' ELSE NULL END AS status,
        COUNT(*)::int AS session_count
       FROM attendance WHERE student_id=$1 AND attendance_date >= CURRENT_DATE-INTERVAL '29 days'
       GROUP BY attendance_date ORDER BY attendance_date`, [student.id]),
    pool.query('SELECT min_attendance_rate FROM school_settings WHERE singleton=TRUE'),
    pool.query(
      `SELECT a.id, a.class_id, a.start_time, a.end_time, a.methods_enabled, a.require_geofence, a.status,
        jsonb_build_object('id', c.id, 'name', c.name, 'subject', c.subject) AS class
       FROM attendance_sessions a JOIN classes c ON c.id=a.class_id
       WHERE a.status='open' AND EXISTS (SELECT 1 FROM class_enrollments ce WHERE ce.class_id=c.id AND ce.student_id=$1)
       ORDER BY a.start_time`, [student.id])
  ]);
  const attendance = summaryResult.rows[0];
  const minimum = Number(settingsResult.rows[0]?.min_attendance_rate ?? 75);
  return res.json({
    student: { id: student.id, student_code: student.student_id, full_name: student.full_name },
    attendance,
    classes: classesResult.rows.map(({ rate, ...item }) => ({ ...item, attendance: { ...item, rate } })),
    heatmap: heatmapResult.rows,
    open_sessions: sessionsResult.rows,
    minimum_attendance_rate: minimum,
    below_minimum: attendance.rate !== null && Number(attendance.rate) < minimum
  });
});

exports.exportCsv = asyncHandler(async (req, res) => {
  const [from, to] = dateBounds(req.query);
  const teacherId = req.user.role === 'teacher' ? req.user.id : null;
  const result = await pool.query(
    `SELECT s.student_id AS student_code, s.full_name, s.gender,
            COALESCE(c.name, (
              SELECT string_agg(DISTINCT fallback_class.name, ', ' ORDER BY fallback_class.name)
              FROM class_enrollments fallback_enrollment
              JOIN classes fallback_class ON fallback_class.id=fallback_enrollment.class_id
              WHERE fallback_enrollment.student_id=a.student_id
                AND fallback_class.archived_at IS NULL
                AND ($3::bigint IS NULL OR fallback_class.teacher_id=$3)
            )) AS class_name,
            a.attendance_date, a.status, COALESCE(a.method, 'manual') AS method
     FROM attendance a
     JOIN students s ON s.id = a.student_id
     LEFT JOIN attendance_sessions ats ON ats.id=a.session_id
     LEFT JOIN classes c ON c.id=ats.class_id
     WHERE a.attendance_date BETWEEN $1::date AND $2::date
       AND ($3::bigint IS NULL OR c.teacher_id=$3 OR (a.session_id IS NULL AND EXISTS (
         SELECT 1 FROM class_enrollments ce
         JOIN classes teacher_class ON teacher_class.id=ce.class_id
         WHERE ce.student_id=a.student_id AND teacher_class.teacher_id=$3 AND teacher_class.archived_at IS NULL
       )))
     ORDER BY a.attendance_date, s.full_name`,
    [from, to, teacherId]
  );
  const csv = toCsv(result.rows, [
    { key: 'student_code', label: 'Student ID' },
    { key: 'full_name', label: 'Full Name' },
    { key: 'gender', label: 'Gender' },
    { key: 'class_name', label: 'Class' },
    { key: 'attendance_date', label: 'Date' },
    { key: 'status', label: 'Status' },
    { key: 'method', label: 'Method' }
  ]);
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="attendance-report.csv"'
  });
  return res.send(csv);
});

exports.monthlySheet = asyncHandler(async (req, res) => {
  const classId = Number(req.query.class_id);
  const [year, monthNumber] = req.query.month.split('-').map(Number);
  const monthStart = `${req.query.month}-01`;
  const monthEnd = `${req.query.month}-${String(new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()).padStart(2, '0')}`;
  const classResult = await pool.query(
    'SELECT id, name, subject, teacher_id FROM classes WHERE id=$1 AND archived_at IS NULL', [classId]
  );
  const classRow = classResult.rows[0];
  if (!classRow) return res.status(404).json({ error: 'Class not found' });
  if (req.user.role === 'teacher' && Number(classRow.teacher_id) !== Number(req.user.id)) {
    return res.status(403).json({ error: 'You do not have permission to view this class sheet' });
  }
  const [studentResult, holidayResult] = await Promise.all([
    pool.query(
      `SELECT s.id, s.student_id, s.full_name, s.gender
       FROM class_enrollments ce JOIN students s ON s.id=ce.student_id
       WHERE ce.class_id=$1 ORDER BY s.full_name`, [classId]
    ),
    pool.query('SELECT date, name FROM school_holidays WHERE date BETWEEN $1::date AND $2::date ORDER BY date', [monthStart, monthEnd])
  ]);
  const studentIds = studentResult.rows.map((student) => student.id);
  const attendanceResult = studentIds.length ? await pool.query(
    `SELECT a.student_id, a.attendance_date, a.status
     FROM attendance a JOIN attendance_sessions ats ON ats.id=a.session_id
     WHERE ats.class_id=$1 AND a.student_id=ANY($2::bigint[])
       AND a.attendance_date BETWEEN $3::date AND $4::date
     ORDER BY a.attendance_date, a.student_id`, [classId, studentIds, monthStart, monthEnd]
  ) : { rows: [] };
  const holidayByDate = new Map(holidayResult.rows.map((holiday) => [String(holiday.date).slice(0, 10), holiday.name]));
  const days = Array.from({ length: new Date(Date.UTC(year, monthNumber, 0)).getUTCDate() }, (_, index) => {
    const date = `${req.query.month}-${String(index + 1).padStart(2, '0')}`;
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    return { date, day: index + 1, is_weekend: weekday === 0 || weekday === 6, is_holiday: holidayByDate.has(date), holiday_name: holidayByDate.get(date) || null };
  });
  const priority = { Excused: 1, Absent: 2, Late: 3, Present: 4 };
  const students = studentResult.rows.map((student) => ({
    ...student, student_code: student.student_id, days: {}, present: 0, late: 0, absent: 0, excused: 0, total: 0, rate: null
  }));
  const byId = new Map(students.map((student) => [Number(student.id), student]));
  for (const record of attendanceResult.rows) {
    const student = byId.get(Number(record.student_id));
    const date = String(record.attendance_date).slice(0, 10);
    const current = student?.days[date];
    if (student && (!current || priority[record.status] > priority[{ P: 'Present', T: 'Late', U: 'Absent', E: 'Excused' }[current]])) {
      student.days[date] = { Present: 'P', Late: 'T', Absent: 'U', Excused: 'E' }[record.status] || '';
    }
  }
  for (const student of students) {
    for (const status of Object.values(student.days)) {
      if (status === 'P') student.present += 1;
      if (status === 'T') student.late += 1;
      if (status === 'U') student.absent += 1;
      if (status === 'E') student.excused += 1;
    }
    student.total = student.present + student.late + student.absent + student.excused;
    const eligible = student.total - student.excused;
    student.rate = eligible > 0 ? Number((((student.present + student.late) / eligible) * 100).toFixed(2)) : null;
  }
  const totals = students.reduce((value, student) => ({
    present: value.present + student.present, late: value.late + student.late,
    absent: value.absent + student.absent, excused: value.excused + student.excused,
    total: value.total + student.total
  }), { present: 0, late: 0, absent: 0, excused: 0, total: 0 });
  return res.json({ class: { id: classRow.id, name: classRow.name, subject: classRow.subject }, month: req.query.month, days, students, totals });
});
