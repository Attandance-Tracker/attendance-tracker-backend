const pool = require('../config/database');
const asyncHandler = require('../utils/asyncHandler');

exports.get = asyncHandler(async (req, res) => {
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  const [students, attendance] = await Promise.all([
    pool.query('SELECT COUNT(*)::int AS total_students FROM students'),
    pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'Present')::int AS present,
         COUNT(*) FILTER (WHERE status = 'Absent')::int AS absent,
         COUNT(*) FILTER (WHERE status = 'Late')::int AS late,
         COUNT(*)::int AS recorded
       FROM attendance WHERE attendance_date = $1::date`,
      [date]
    )
  ]);
  const stats = attendance.rows[0];
  const totalStudents = students.rows[0].total_students;
  const attendancePercentage = totalStudents === 0
    ? 0
    : Number(((stats.present + stats.late) / totalStudents * 100).toFixed(2));

  return res.json({
    date,
    total_students: totalStudents,
    present: stats.present,
    absent: stats.absent,
    late: stats.late,
    unrecorded: Math.max(totalStudents - stats.recorded, 0),
    attendance_percentage: attendancePercentage
  });
});
