const studentService = require('../services/studentService');
const asyncHandler = require('../utils/asyncHandler');

exports.list = asyncHandler(async (req, res) => {
  const result = await studentService.listStudents({
    search: req.query.search, classId: req.query.class_id, membership: req.query.membership, isActive: req.query.is_active,
    page: Number(req.query.page || 1), limit: Number(req.query.limit || 100),
    excludeStaff: req.query.exclude_staff === 'true',
    userId: req.user.role === 'student' ? req.user.id : null,
    teacherId: req.user.role === 'teacher' ? req.user.id : null
  });
  return res.json({ ...result, students: result.items });
});

exports.get = asyncHandler(async (req, res) => {
  if (req.user.role === 'student') {
    const own = await studentService.listStudents({ userId: req.user.id, limit: 1 });
    if (Number(own.items[0]?.id) !== Number(req.params.id)) return res.status(403).json({ error: 'You do not have permission to view this student' });
  }
  if (req.user.role === 'teacher' && !(await studentService.teacherCanViewStudent(req.user.id, req.params.id))) {
    return res.status(403).json({ error: 'You do not have permission to view this student' });
  }
  const student = await studentService.getStudent(req.params.id);
  if (!student) return res.status(404).json({ error: 'Student not found' });
  return res.json({ student });
});

exports.create = asyncHandler(async (req, res) => {
  const classId = req.body.class_id ? Number(req.body.class_id) : null;
  if (req.user.role === 'teacher' && !classId) {
    return res.status(400).json({ error: 'Choose one of your classes when adding a student.' });
  }
  const student = await studentService.createStudent(req.body, {
    classId,
    teacherId: req.user.role === 'teacher' ? req.user.id : null
  });
  return res.status(201).json({ student });
});

exports.update = asyncHandler(async (req, res) => {
  if (req.user.role === 'teacher' && !(await studentService.teacherCanViewStudent(req.user.id, req.params.id))) {
    return res.status(403).json({ error: 'You can edit only students enrolled in your classes.' });
  }
  const student = await studentService.updateStudent(req.params.id, req.body);
  if (!student) return res.status(404).json({ error: 'Student not found' });
  return res.json({ student });
});

exports.remove = asyncHandler(async (req, res) => {
  const deleted = await studentService.deleteStudent(req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Student not found' });
  return res.status(204).end();
});
