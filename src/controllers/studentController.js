const studentService = require('../services/studentService');
const asyncHandler = require('../utils/asyncHandler');

exports.list = asyncHandler(async (req, res) => {
  const students = await studentService.listStudents(req.query.search);
  return res.json({ students });
});

exports.get = asyncHandler(async (req, res) => {
  const student = await studentService.getStudent(req.params.id);
  if (!student) return res.status(404).json({ error: 'Student not found' });
  return res.json({ student });
});

exports.create = asyncHandler(async (req, res) => {
  const student = await studentService.createStudent(req.body);
  return res.status(201).json({ student });
});

exports.update = asyncHandler(async (req, res) => {
  const student = await studentService.updateStudent(req.params.id, req.body);
  if (!student) return res.status(404).json({ error: 'Student not found' });
  return res.json({ student });
});

exports.remove = asyncHandler(async (req, res) => {
  const deleted = await studentService.deleteStudent(req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Student not found' });
  return res.status(204).end();
});
