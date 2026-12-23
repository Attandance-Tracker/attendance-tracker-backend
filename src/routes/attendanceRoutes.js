const express = require('express');
const attendanceController = require('../controllers/attendanceController');
const authenticate = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateRequest');
const {
  createAttendanceValidator,
  updateAttendanceValidator,
  attendanceQueryValidator
} = require('../validators/attendanceValidator');

const router = express.Router();
router.use(authenticate);

router.get('/history', attendanceQueryValidator, validateRequest, attendanceController.list);
router.get('/', attendanceQueryValidator, validateRequest, attendanceController.list);
router.post('/', createAttendanceValidator, validateRequest, attendanceController.create);
router.put('/:id', updateAttendanceValidator, validateRequest, attendanceController.update);

module.exports = router;
