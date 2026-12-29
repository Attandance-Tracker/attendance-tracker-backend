const attendanceService = require('../services/attendanceService');
const sessionService = require('../services/sessionService');
const faceService = require('../services/faceService');
const asyncHandler = require('../utils/asyncHandler');

exports.list = asyncHandler(async (req, res) => {
  const filters = { ...req.query };
  if (req.user.role === 'student') {
    const student = await sessionService.studentForUser(req.user.id);
    filters.student_id = student.id;
  } else if (req.user.role === 'teacher') {
    filters.teacher_id = req.user.id;
  }
  const records = await attendanceService.listAttendance(filters);
  return res.json({ attendance: records });
});

exports.create = asyncHandler(async (req, res) => {
  if (!['admin', 'teacher'].includes(req.user.role)) return res.status(403).json({ error: 'Staff permission is required' });
  const status = ({ P: 'Present', T: 'Late', U: 'Absent', E: 'Excused' })[req.body.status] || req.body.status;
  const record = await attendanceService.createAttendance({ ...req.body, status });
  return res.status(201).json({ attendance: record });
});

exports.update = asyncHandler(async (req, res) => {
  const record = await sessionService.updateAttendance(req.user, req.params.id, req.body);
  if (!record) return res.status(404).json({ error: 'Attendance record not found' });
  return res.json({ attendance: record });
});

exports.manual = asyncHandler(async (req, res) => {
  if (!['admin', 'teacher'].includes(req.user.role)) return res.status(403).json({ error: 'Staff permission is required' });
  const records = await sessionService.saveManualAttendance(req.user, req.body.session_id, req.body.records);
  if (!records) return res.status(404).json({ error: 'Attendance session not found' });
  return res.status(201).json({ records });
});

exports.studentQr = asyncHandler(async (req, res) => res.json(await sessionService.issueStudentQr(req.user)));

exports.checkInCode = asyncHandler(async (req, res) => {
  const result = await sessionService.checkInWithCode(req.user, req.body);
  return res.json(result);
});

exports.checkInQr = asyncHandler(async (req, res) => {
  const result = await sessionService.checkInWithQr(req.user, req.body.token, req.body);
  return res.json(result);
});

exports.checkInStudentQr = asyncHandler(async (req, res) => {
  const result = await sessionService.checkInStudentQr(req.user, req.body);
  if (!result) return res.status(404).json({ error: 'Attendance session not found' });
  return res.json(result);
});

exports.checkInFace = asyncHandler(async (req, res) => res.json(await faceService.checkIn(req.user, req.body)));

exports.confirmFaceAttendance = asyncHandler(async (req, res) => {
  const result = await sessionService.confirmFaceAttendance(req.user, req.body.session_id, req.body.student_id);
  if (!result) return res.status(404).json({ error: 'Attendance session not found' });
  return res.json(result);
});
