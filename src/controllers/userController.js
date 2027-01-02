const { body, param, query, validationResult } = require('express-validator');
const asyncHandler = require('../utils/asyncHandler');
const userService = require('../services/userService');
const authService = require('../services/authService');

function validate(req, res, next) {
  const errors = validationResult(req);
  if (errors.isEmpty()) return next();
  return res.status(400).json({ error: 'Validation failed', details: errors.array().map(({ path, msg }) => ({ field: path, message: msg })) });
}

exports.listValidators = [
  query('search').optional().isLength({ max: 120 }),
  query('role').optional().isIn(['admin', 'teacher', 'student']),
  query('class_id').optional().isInt({ min: 1 }),
  query('is_active').optional().isIn(['true', 'false']),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 500 }),
  validate
];

exports.idValidators = [
  param('id').isInt({ min: 1 }),
  validate
];

exports.readAvatar = asyncHandler(async (req, res) => {
  const avatar = await authService.readAvatar(Number(req.params.id));
  if (!avatar) return res.status(404).json({ error: 'Avatar not found' });
  res.set({ 'Content-Type': avatar.contentType, 'Content-Length': String(avatar.data.length), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=300' });
  return res.send(avatar.data);
});

/*
 * Keep writes role-scoped and validate before the service opens a transaction.
 */
exports.createValidators = [
  body('full_name').trim().isLength({ min: 1, max: 150 }).withMessage('Full name is required'),
  body('username').optional({ values: 'falsy' }).trim().isLength({ min: 2, max: 60 }).withMessage('Username must be 2 to 60 characters'),
  body('email').trim().isEmail().withMessage('Email must be valid').isLength({ max: 254 }),
  body('password').isString().isLength({ min: 8, max: 200 }).withMessage('Password must be at least 8 characters'),
  body('role').isIn(['admin', 'teacher', 'student']).withMessage('Role must be admin, teacher, or student'),
  body('student_code').optional({ values: 'null' }).trim().isLength({ max: 50 }),
  body('student_code').if(body('role').equals('student')).trim().notEmpty().withMessage('Student code is required for student accounts'),
  body('teacher_code').optional({ values: 'falsy' }).trim().isLength({ max: 50 }),
  body('staff_code').optional({ values: 'falsy' }).trim().isLength({ max: 50 }),
  body('gender').optional({ values: 'null' }).isIn(['Male', 'Female', 'Other']),
  body('phone').optional({ values: 'null' }).isLength({ max: 30 }),
  body('language').optional().isIn(['en', 'km']),
  validate
];

exports.updateValidators = [
  param('id').isInt({ min: 1 }),
  body().custom((value) => value && Object.keys(value).length > 0).withMessage('At least one field is required'),
  body('full_name').optional().trim().isLength({ min: 1, max: 150 }),
  body('username').optional({ values: 'falsy' }).trim().isLength({ min: 2, max: 60 }).withMessage('Username must be 2 to 60 characters'),
  body('email').optional().trim().isEmail().withMessage('Email must be valid').isLength({ max: 254 }),
  body('password').optional().isString().isLength({ min: 8, max: 200 }).withMessage('Password must be 8 to 200 characters'),
  body('role').optional().isIn(['teacher', 'student']),
  body('student_code').optional({ values: 'null' }).trim().isLength({ max: 50 }),
  body('teacher_code').optional({ values: 'falsy' }).trim().isLength({ max: 50 }),
  body('staff_code').optional({ values: 'falsy' }).trim().isLength({ max: 50 }),
  body('gender').optional({ values: 'null' }).isIn(['Male', 'Female', 'Other']),
  body('phone').optional({ values: 'null' }).isLength({ max: 30 }),
  body('language').optional().isIn(['en', 'km']),
  validate
];

exports.statusValidators = [
  param('id').isInt({ min: 1 }),
  body('is_active').isBoolean(),
  validate
];

exports.list = asyncHandler(async (req, res) => res.json(await userService.listUsers({
  search: req.query.search,
  role: req.query.role,
  class_id: req.query.class_id,
  is_active: req.query.is_active,
  page: Number(req.query.page || 1),
  limit: Number(req.query.limit || 100)
})));

exports.get = asyncHandler(async (req, res) => {
  const user = await userService.getUser(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  return res.json(user);
});

exports.create = asyncHandler(async (req, res) => res.status(201).json(await userService.createUser(req.body, req.user.id)));

exports.update = asyncHandler(async (req, res) => {
  const user = await userService.updateUser(req.params.id, req.body, req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  return res.json(user);
});

exports.setActive = asyncHandler(async (req, res) => {
  const user = await userService.setActive(req.params.id, req.body.is_active, req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  return res.json(user);
});

exports.remove = asyncHandler(async (req, res) => {
  const deleted = await userService.deleteUser(req.params.id, req.user.id);
  if (!deleted) return res.status(404).json({ error: 'User not found' });
  return res.status(204).end();
});

exports.import = asyncHandler(async (req, res) => {
  const result = await userService.importUsers(req.body.rows, req.user.id);
  return res.json(result);
});
