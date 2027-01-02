const express = require('express');
const authenticate = require('../middleware/authMiddleware');
const authorize = require('../middleware/roleMiddleware');
const validateRequest = require('../middleware/validateRequest');
const teacherController = require('../controllers/teacherController');

const router = express.Router();
router.use(authenticate);
router.get('/', authorize('admin'), teacherController.listValidators, validateRequest, teacherController.list);
router.get('/me', authorize('teacher'), teacherController.me);
router.get('/:id', authorize('admin', 'teacher'), teacherController.idValidators, validateRequest, teacherController.get);

module.exports = router;
