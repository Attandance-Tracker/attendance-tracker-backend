const express = require('express');
const { body, param, query, validationResult } = require('express-validator');
const classController = require('../controllers/classController');
const authenticate = require('../middleware/authMiddleware');
const authorize = require('../middleware/roleMiddleware');

const router = express.Router();
function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Validation failed', details: errors.array().map(({ path, msg }) => ({ field: path, message: msg })) });
  return next();
}
const id = param('id').isInt({ min: 1 });
const classId = param('classId').isInt({ min: 1 });
const studentId = param('studentId').isInt({ min: 1 });
const classBody = [
  body('name').trim().isLength({ min: 1, max: 120 }),
  body('subject').trim().isLength({ min: 1, max: 120 }),
  body('room').optional({ values: 'null' }).isLength({ max: 120 }),
  body('term').trim().isLength({ min: 1, max: 80 }),
  body('schedule').optional().isObject(),
  body('teacher_id').optional({ values: 'null' }).isInt({ min: 1 }),
  validate
];
const patchBody = [
  body().custom((value) => value && Object.keys(value).length > 0),
  body('name').optional().trim().isLength({ min: 1, max: 120 }),
  body('subject').optional().trim().isLength({ min: 1, max: 120 }),
  body('room').optional({ values: 'null' }).isLength({ max: 120 }),
  body('term').optional().trim().isLength({ min: 1, max: 80 }),
  body('schedule').optional().isObject(),
  body('teacher_id').optional({ values: 'null' }).isInt({ min: 1 }),
  validate
];

router.use(authenticate);
router.get('/', authorize('admin', 'teacher', 'student'), query('search').optional().isLength({ max: 120 }), query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 500 }), validate, classController.list);
router.get('/:id/students', authorize('admin', 'teacher'), id, query('membership').optional().isIn(['enrolled', 'available']), query('limit').optional().isInt({ min: 1, max: 500 }), validate, classController.students);
router.get('/:id', authorize('admin', 'teacher', 'student'), id, validate, classController.get);
router.post('/', authorize('admin', 'teacher'), classBody, classController.create);
router.patch('/:id', authorize('admin', 'teacher'), id, patchBody, classController.update);
router.delete('/:id/permanent', authorize('admin'), id, validate, classController.remove);
router.delete('/:id', authorize('admin', 'teacher'), id, validate, classController.archive);

module.exports = router;
