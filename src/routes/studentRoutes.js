const express = require('express');
const studentController = require('../controllers/studentController');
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

router.get('/', studentController.list);
router.get('/:id', studentIdValidator, validateRequest, studentController.get);
router.post('/', authorize('admin'), createStudentValidator, validateRequest, studentController.create);
router.put('/:id', authorize('admin'), updateStudentValidator, validateRequest, studentController.update);
router.delete('/:id', authorize('admin'), studentIdValidator, validateRequest, studentController.remove);

module.exports = router;
