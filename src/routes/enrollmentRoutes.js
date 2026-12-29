const express = require('express');
const { body, param, validationResult } = require('express-validator');
const classController = require('../controllers/classController');
const authenticate = require('../middleware/authMiddleware');
const authorize = require('../middleware/roleMiddleware');

const router = express.Router();
function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Validation failed', details: errors.array().map(({ path, msg }) => ({ field: path, message: msg })) });
  return next();
}
router.use(authenticate, authorize('admin', 'teacher'));
router.get('/', classController.listEnrollments);
router.post('/', body('class_id').isInt({ min: 1 }), body('student_ids').isArray({ min: 1, max: 500 }), body('student_ids.*').isInt({ min: 1 }), validate, classController.enroll);
router.post('/import', body('class_id').isInt({ min: 1 }), body('rows').isArray({ min: 1, max: 1000 }), validate, classController.importEnrollments);
router.delete('/:classId/:studentId', param('classId').isInt({ min: 1 }), param('studentId').isInt({ min: 1 }), validate, classController.removeEnrollment);

module.exports = router;
