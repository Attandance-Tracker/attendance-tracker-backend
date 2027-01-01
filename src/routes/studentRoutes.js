const express = require('express');
const { body, query } = require('express-validator');
const studentController = require('../controllers/studentController');
const studentPhotoController = require('../controllers/studentPhotoController');
const authenticate = require('../middleware/authMiddleware');
const authorize = require('../middleware/roleMiddleware');
const validateRequest = require('../middleware/validateRequest');
const {
  createStudentValidator,
  updateStudentValidator,
  studentIdValidator
} = require('../validators/studentValidator');

const router = express.Router();
router.use(authenticate);

router.get('/', authorize('admin', 'teacher', 'student'),
  query('search').optional().isLength({ max: 120 }), query('class_id').optional().isInt({ min: 1 }),
  query('membership').optional().isIn(['enrolled', 'available']), query('is_active').optional().isIn(['true', 'false']), query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 500 }), query('exclude_staff').optional().isIn(['true', 'false']), validateRequest, studentController.list);
router.get('/:id/photo', authorize('admin', 'teacher', 'student'), studentIdValidator, validateRequest, studentPhotoController.read);
router.put('/:id/photo', authorize('admin', 'teacher', 'student'),
  studentIdValidator,
  body('photo_consent').custom((value) => value === true),
  body('photo_base64').isString().isLength({ min: 1, max: 70000 }),
  validateRequest,
  studentPhotoController.update);
router.delete('/:id/photo', authorize('admin', 'teacher', 'student'), studentIdValidator, validateRequest, studentPhotoController.remove);
router.get('/:id', authorize('admin', 'teacher', 'student'), studentIdValidator, validateRequest, studentController.get);
router.post('/', authorize('admin', 'teacher'),
  body('class_id').optional({ values: 'falsy' }).isInt({ min: 1 }),
  createStudentValidator, validateRequest, studentController.create);
router.put('/:id', authorize('admin', 'teacher'), updateStudentValidator, validateRequest, studentController.update);
router.delete('/:id', authorize('admin'), studentIdValidator, validateRequest, studentController.remove);

module.exports = router;
