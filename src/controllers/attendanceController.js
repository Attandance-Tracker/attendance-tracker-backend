const attendanceService = require('../services/attendanceService');
const asyncHandler = require('../utils/asyncHandler');

exports.list = asyncHandler(async (req, res) => {
  const records = await attendanceService.listAttendance(req.query);
  return res.json({ attendance: records });
});

exports.create = asyncHandler(async (req, res) => {
  const record = await attendanceService.createAttendance(req.body);
  return res.status(201).json({ attendance: record });
});

exports.update = asyncHandler(async (req, res) => {
  const record = await attendanceService.updateAttendance(req.params.id, req.body.status);
  if (!record) return res.status(404).json({ error: 'Attendance record not found' });
  return res.json({ attendance: record });
});
