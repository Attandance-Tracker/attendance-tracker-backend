const pool = require('../config/database');
const asyncHandler = require('../utils/asyncHandler');

exports.get = asyncHandler(async (req, res) => {
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  const teacherId = req.user.role === 'teacher' ? req.user.id : null;
  const [students, attendance, classes] = await Promise.all([
    pool.query(
      `SELECT COUNT(DISTINCT s.id)::int AS total_students
       FROM students s
       LEFT JOIN users u ON u.id = s.user_id
       WHERE (u.id IS NULL OR u.role = 'student')
         AND s.student_id NOT ILIKE 'TEACH-%'
         AND s.student_id NOT ILIKE 'STAFF-%'
         AND s.student_id NOT ILIKE 'TCH-%'
         AND NOT EXISTS (
           SELECT 1 FROM teachers t
           WHERE t.user_id = s.user_id
              OR (s.email IS NOT NULL AND LOWER(t.email) = LOWER(s.email))
         )
         AND ($1::bigint IS NULL OR EXISTS (
           SELECT 1 FROM class_enrollments ce JOIN classes c ON c.id=ce.class_id
           WHERE ce.student_id=s.id AND c.teacher_id=$1 AND c.archived_at IS NULL
         ))`, [teacherId]),
    pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'Present')::int AS present,
         COUNT(*) FILTER (WHERE status = 'Absent')::int AS absent,
         COUNT(*) FILTER (WHERE status = 'Late')::int AS late,
         COUNT(*) FILTER (WHERE status = 'Excused')::int AS excused,
         COUNT(*)::int AS recorded
       FROM attendance a
       WHERE a.attendance_date = $1::date
         AND ($2::bigint IS NULL OR EXISTS (
           SELECT 1 FROM attendance_sessions ats JOIN classes c ON c.id=ats.class_id
           WHERE ats.id=a.session_id AND c.teacher_id=$2 AND c.archived_at IS NULL
         ))`,
      [date, teacherId]
    ),
    pool.query(
      `SELECT COUNT(DISTINCT c.id)::int AS total_classes,
         COUNT(DISTINCT a.id) FILTER (WHERE a.start_time >= date_trunc('week', CURRENT_DATE)
           AND a.start_time < date_trunc('week', CURRENT_DATE) + INTERVAL '7 days')::int AS sessions_this_week
       FROM classes c LEFT JOIN attendance_sessions a ON a.class_id=c.id
       WHERE c.archived_at IS NULL AND ($1::bigint IS NULL OR c.teacher_id=$1)`, [teacherId]
    )
  ]);
  const stats = attendance.rows[0];
  const totalStudents = students.rows[0].total_students;
  const eligible = stats.recorded - stats.excused;
  const attendancePercentage = totalStudents === 0
    ? 0
    : eligible <= 0 ? 0 : Number(((stats.present + stats.late) / eligible * 100).toFixed(2));

  return res.json({
    date,
    total_students: totalStudents,
    total_classes: classes.rows[0].total_classes,
    sessions_this_week: classes.rows[0].sessions_this_week,
    present: stats.present,
    absent: stats.absent,
    late: stats.late,
    excused: stats.excused,
    recorded: stats.recorded,
    unrecorded: Math.max(totalStudents - stats.recorded, 0),
    attendance_percentage: attendancePercentage
  });
});
