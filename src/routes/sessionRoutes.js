const express = require('express');
const { body, param, query, validationResult } = require('express-validator');
const sessionController = require('../controllers/sessionController');
const authenticate = require('../middleware/authMiddleware');
const authorize = require('../middleware/roleMiddleware');

const router = express.Router();
function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Validation failed', details: errors.array().map(({ path, msg }) => ({ field: path, message: msg })) });
  return next();
}
const id = param('id').isInt({ min: 1 });
const sessionFields = [
  body('class_id').isInt({ min: 1 }),
  body('start_time').isISO8601({ strict: true }),
  body('end_time').isISO8601({ strict: true }),
  body('late_after_minutes').optional().isInt({ min: 0, max: 240 }),
  body('methods_enabled').isArray({ min: 1, max: 4 }),
  body('methods_enabled.*').isIn(['manual', 'code', 'qr', 'face']),
  body('require_geofence').optional().isBoolean(),
  validate
];
const patchFields = [
  body().custom((value) => value && Object.keys(value).length > 0),
  body('start_time').optional().isISO8601({ strict: true }),
  body('end_time').optional().isISO8601({ strict: true }),
  body('late_after_minutes').optional().isInt({ min: 0, max: 240 }),
  body('methods_enabled').optional().isArray({ min: 1, max: 4 }),
  body('methods_enabled.*').optional().isIn(['manual', 'code', 'qr', 'face']),
  body('require_geofence').optional().isBoolean(),
  validate
];

router.use(authenticate);
router.get('/', authorize('admin', 'teacher', 'student'), query('status').optional().isIn(['scheduled', 'open', 'closed']), query('class_id').optional().isInt({ min: 1 }), query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 500 }), validate, sessionController.list);
router.post('/', authorize('admin', 'teacher'), sessionFields, sessionController.create);
router.get('/:id/roster', authorize('admin', 'teacher'), id, validate, sessionController.roster);
router.post('/:id/start', authorize('admin', 'teacher'), id, validate, sessionController.start);
router.post('/:id/generate-code', authorize('admin', 'teacher'), id, validate, sessionController.generateCode);
router.post('/:id/rotate-qr', authorize('admin', 'teacher'), id, validate, sessionController.rotateQr);
router.post('/:id/close', authorize('admin', 'teacher'), id, validate, sessionController.close);
router.post('/:id/end', authorize('admin', 'teacher'), id, validate, sessionController.close);
router.patch('/:id', authorize('admin', 'teacher'), id, patchFields, sessionController.update);
router.get('/:id', authorize('admin', 'teacher'), id, validate, sessionController.get);

module.exports = router;
