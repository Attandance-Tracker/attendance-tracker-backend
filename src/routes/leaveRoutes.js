const express = require('express');
const { body, param, query, validationResult } = require('express-validator');
const leaveController = require('../controllers/leaveController');
const authenticate = require('../middleware/authMiddleware');
const authorize = require('../middleware/roleMiddleware');

const router = express.Router();
function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Validation failed', details: errors.array().map(({ path, msg }) => ({ field: path, message: msg })) });
  return next();
}
router.use(authenticate);
router.get('/', authorize('admin', 'teacher', 'student'), query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 100 }), query('status').optional().isIn(['pending', 'approved', 'rejected']), validate, leaveController.list);
router.post('/', authorize('student'), body('class_id').optional({ values: 'falsy' }).isInt({ min: 1 }), body('start_date').isISO8601({ strict: true }), body('end_date').isISO8601({ strict: true }), body('reason').trim().isLength({ min: 3, max: 2000 }), validate, leaveController.create);
router.put('/:id/attachment', authorize('student'), param('id').isInt({ min: 1 }), validate, express.raw({ type: () => true, limit: '5mb' }), leaveController.attach);
router.get('/:id/attachment', authorize('admin', 'teacher', 'student'), param('id').isInt({ min: 1 }), validate, leaveController.download);
router.patch('/:id/:decision', authorize('admin', 'teacher'), param('id').isInt({ min: 1 }), param('decision').isIn(['approve', 'reject']), body('review_note').optional().isLength({ max: 1000 }), validate, leaveController.review);
router.delete('/:id', authorize('admin', 'teacher', 'student'), param('id').isInt({ min: 1 }), validate, leaveController.remove);

module.exports = router;
