const { param, query } = require('express-validator');
const asyncHandler = require('../utils/asyncHandler');
const teacherService = require('../services/teacherService');

exports.listValidators = [
  query('search').optional().isLength({ max: 120 }),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 500 })
];

exports.idValidators = [param('id').isInt({ min: 1 })];

exports.list = asyncHandler(async (req, res) => {
  const result = await teacherService.listTeachers({
    search: req.query.search,
    page: Number(req.query.page || 1),
    limit: Number(req.query.limit || 100)
  });
  return res.json(result);
});

exports.me = asyncHandler(async (req, res) => {
  const teacher = await teacherService.getTeacherByUserId(req.user.id);
  if (!teacher) return res.status(404).json({ error: 'Teacher profile not found' });
  return res.json({ teacher });
});

exports.get = asyncHandler(async (req, res) => {
  const teacher = await teacherService.getTeacherById(req.params.id);
  if (!teacher) return res.status(404).json({ error: 'Teacher profile not found' });
  if (req.user.role === 'teacher' && Number(teacher.user_id) !== Number(req.user.id)) {
    return res.status(403).json({ error: 'You can only view your own teacher profile.' });
  }
  return res.json({ teacher });
});
