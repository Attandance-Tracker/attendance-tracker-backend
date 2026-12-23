const express = require('express');
const { param } = require('express-validator');
const reportController = require('../controllers/reportController');
const authenticate = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateRequest');
const { attendanceQueryValidator } = require('../validators/attendanceValidator');

const router = express.Router();
router.use(authenticate);

router.get('/export', attendanceQueryValidator, validateRequest, reportController.exportCsv);
router.get('/student/:id', param('id').isInt({ min: 1 }).withMessage('Student ID must be a positive integer'),
  attendanceQueryValidator, validateRequest, reportController.student);
router.get('/', attendanceQueryValidator, validateRequest, reportController.summary);

module.exports = router;
