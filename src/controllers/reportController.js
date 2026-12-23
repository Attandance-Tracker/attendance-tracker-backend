const pool = require('../config/database');
const asyncHandler = require('../utils/asyncHandler');
const { toCsv } = require('../utils/csv');

function dateBounds(query) {
  if (query.date) return [query.date, query.date];
  const from = query.from || '0001-01-01';
  const to = query.to || '9999-12-31';
  return [from, to];
}

exports.summary = asyncHandler(async (req, res) => {
  const [from, to] = dateBounds(req.query);
  const result = await pool.query(
    `SELECT s.id, s.student_id, s.full_name,
            COUNT(a.id)::int AS total,
            COUNT(a.id) FILTER (WHERE a.status = 'Present')::int AS present,
            COUNT(a.id) FILTER (WHERE a.status = 'Absent')::int AS absent,
            COUNT(a.id) FILTER (WHERE a.status = 'Late')::int AS late,
            CASE WHEN COUNT(a.id) = 0 THEN 0
                 ELSE ROUND(100.0 * COUNT(a.id) FILTER (WHERE a.status IN ('Present', 'Late')) / COUNT(a.id), 2)::float8
            END AS attendance_rate
     FROM students s
     LEFT JOIN attendance a ON a.student_id = s.id
       AND a.attendance_date BETWEEN $1::date AND $2::date
     GROUP BY s.id
     ORDER BY s.full_name`,
    [from, to]
  );
  const totals = result.rows.reduce((aggregate, row) => ({
    total_records: aggregate.total_records + row.total,
    present: aggregate.present + row.present,
    absent: aggregate.absent + row.absent,
    late: aggregate.late + row.late
  }), { total_records: 0, present: 0, absent: 0, late: 0 });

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

  const result = await pool.query(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE status = 'Present')::int AS present,
            COUNT(*) FILTER (WHERE status = 'Absent')::int AS absent,
            COUNT(*) FILTER (WHERE status = 'Late')::int AS late,
            CASE WHEN COUNT(*) = 0 THEN 0
                 ELSE ROUND(100.0 * COUNT(*) FILTER (WHERE status IN ('Present', 'Late')) / COUNT(*), 2)::float8
            END AS attendance_rate
     FROM attendance
     WHERE student_id = $1 AND attendance_date BETWEEN $2::date AND $3::date`,
    [student.id, from, to]
  );
  const history = await pool.query(
    `SELECT id, attendance_date, status
     FROM attendance
     WHERE student_id = $1 AND attendance_date BETWEEN $2::date AND $3::date
     ORDER BY attendance_date DESC`,
    [student.id, from, to]
  );

  return res.json({
    student,
    from: req.query.from || null,
    to: req.query.to || null,
    summary: result.rows[0],
    history: history.rows
  });
});

exports.exportCsv = asyncHandler(async (req, res) => {
  const [from, to] = dateBounds(req.query);
  const result = await pool.query(
    `SELECT s.student_id AS student_code, s.full_name,
            a.attendance_date, a.status
     FROM attendance a
     JOIN students s ON s.id = a.student_id
     WHERE a.attendance_date BETWEEN $1::date AND $2::date
     ORDER BY a.attendance_date, s.full_name`,
    [from, to]
  );
  const csv = toCsv(result.rows, [
    { key: 'student_code', label: 'Student ID' },
    { key: 'full_name', label: 'Full Name' },
    { key: 'attendance_date', label: 'Date' },
    { key: 'status', label: 'Status' }
  ]);
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="attendance-report.csv"'
  });
  return res.send(csv);
});
