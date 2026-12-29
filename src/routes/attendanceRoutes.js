const express = require('express');
const { body } = require('express-validator');
const attendanceController = require('../controllers/attendanceController');
const authenticate = require('../middleware/authMiddleware');
const authorize = require('../middleware/roleMiddleware');
const validateRequest = require('../middleware/validateRequest');
const { codeCheckInLimiter, faceCheckInLimiter } = require('../middleware/rateLimiter');
const {
  createAttendanceValidator,
  updateAttendanceValidator,
  attendanceQueryValidator
} = require('../validators/attendanceValidator');

const router = express.Router();
router.use(authenticate);

router.get('/student-qr', authorize('student'), attendanceController.studentQr);
router.post('/check-in/code', authorize('student'), codeCheckInLimiter, attendanceController.checkInCode);
router.post('/check-in/qr', authorize('student'), attendanceController.checkInQr);
router.post('/check-in/student-qr', authorize('admin', 'teacher'), attendanceController.checkInStudentQr);
router.post('/check-in/face', authorize('admin', 'teacher', 'student'), faceCheckInLimiter, attendanceController.checkInFace);
router.post('/check-in/face/manual-confirm', authorize('admin', 'teacher'), faceCheckInLimiter,
  body('session_id').isInt({ min: 1 }), body('student_id').isInt({ min: 1 }), validateRequest,
  attendanceController.confirmFaceAttendance);
router.post('/manual', authorize('admin', 'teacher'), attendanceController.manual);
router.get('/history', attendanceQueryValidator, validateRequest, attendanceController.list);
router.get('/', attendanceQueryValidator, validateRequest, attendanceController.list);
router.post('/', authorize('admin'), createAttendanceValidator, validateRequest, attendanceController.create);
router.put('/:id', authorize('admin', 'teacher'), updateAttendanceValidator, validateRequest, attendanceController.update);

module.exports = router;
