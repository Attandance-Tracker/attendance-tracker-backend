const express = require('express');
const { body, param, query, validationResult } = require('express-validator');
const faceController = require('../controllers/faceController');
const authenticate = require('../middleware/authMiddleware');
const authorize = require('../middleware/roleMiddleware');

const router = express.Router();
function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Validation failed', details: errors.array().map(({ path, msg }) => ({ field: path, message: msg })) });
  return next();
}
router.use(authenticate);
router.get('/summary', authorize('admin'), faceController.summary);
router.get('/roster', authorize('admin'),
  query('search').optional().isLength({ max: 120 }),
  query('student_id').optional().isInt({ min: 1 }),
  query('class_id').optional().isInt({ min: 1 }),
  query('is_active').optional().isIn(['true', 'false']),
  query('face_status').optional().isIn(['all', 'registered', 'pending', 're-enroll-required']),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 500 }),
  validate,
  faceController.roster);
router.get('/status', authorize('admin', 'teacher', 'student'), query('student_id').optional().isInt({ min: 1 }), validate, faceController.status);
router.post('/register', authorize('admin', 'teacher', 'student'),
  body('consent').custom((value) => value === true),
  body('model').equals('human-faceres'),
  body('photo_consent').optional().isBoolean(),
  body('photo_base64').optional().isString().isLength({ min: 1, max: 70000 }),
  body('student_id').optional().isInt({ min: 1 }),
  body('samples').isArray({ min: 1, max: 5 }),
  validate,
  faceController.register);
router.post('/calibrate', authorize('admin'),
  body('class_id').isInt({ min: 1 }),
  body('samples').isArray({ min: 2, max: 40 }),
  validate,
  faceController.calibrate);
router.delete('/me', authorize('student'), faceController.removeMe);
router.delete('/:studentId', authorize('admin'), param('studentId').isInt({ min: 1 }), validate, faceController.removeStudent);
router.post('/challenges', authorize('admin', 'teacher', 'student'), body('session_id').isInt({ min: 1 }), validate, faceController.challenge);
router.post('/kiosk/verify-pin', authorize('admin', 'teacher'), body('pin').isString().isLength({ min: 4, max: 64 }), validate, faceController.verifyKioskPin);

module.exports = router;
