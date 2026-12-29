const express = require('express');
const { param, query } = require('express-validator');
const reportController = require('../controllers/reportController');
const authenticate = require('../middleware/authMiddleware');
const authorize = require('../middleware/roleMiddleware');
const validateRequest = require('../middleware/validateRequest');
const { attendanceQueryValidator } = require('../validators/attendanceValidator');
const monthlySheetValidator = [
  query('class_id').isInt({ min: 1 }).withMessage('Class ID must be a positive integer'),
  query('month').matches(/^\d{4}-(0[1-9]|1[0-2])$/).withMessage('Month must use YYYY-MM format')
];

const router = express.Router();
router.use(authenticate);

router.get('/student-dashboard', authorize('student'), reportController.studentDashboard);
router.get('/monthly-sheet', authorize('admin', 'teacher'), monthlySheetValidator, validateRequest, reportController.monthlySheet);
router.get('/export', authorize('admin', 'teacher'), attendanceQueryValidator, validateRequest, reportController.exportCsv);
router.get('/student/:id', authorize('admin', 'teacher'), param('id').isInt({ min: 1 }).withMessage('Student ID must be a positive integer'),
  attendanceQueryValidator, validateRequest, reportController.student);
router.get('/', authorize('admin', 'teacher'), attendanceQueryValidator, validateRequest, reportController.summary);

module.exports = router;
