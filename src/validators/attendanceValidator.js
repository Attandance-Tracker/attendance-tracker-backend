const { body, param, query } = require('express-validator');
const { isValidDate } = require('./dateValidator');

exports.createAttendanceValidator = [
  body('student_id').isInt({ min: 1 }).withMessage('Student ID must be a positive integer'),
  body('attendance_date').custom(isValidDate).withMessage('Attendance date must be a valid YYYY-MM-DD date'),
  body('status').isIn(['Present', 'Absent', 'Late', 'Excused', 'P', 'T', 'U', 'E']).withMessage('Attendance status is invalid')
];
exports.updateAttendanceValidator = [
  param('id').isInt({ min: 1 }).withMessage('Attendance ID must be a positive integer'),
  body('status').isIn(['Present', 'Absent', 'Late', 'Excused', 'P', 'T', 'U', 'E']).withMessage('Attendance status is invalid')
];
exports.attendanceQueryValidator = [
  query('date').optional().custom(isValidDate).withMessage('Date must be a valid YYYY-MM-DD date'),
  query('from').optional().custom(isValidDate).withMessage('From must be a valid YYYY-MM-DD date'),
  query('to').optional().custom(isValidDate).withMessage('To must be a valid YYYY-MM-DD date'),
  query('to').custom((to, { req }) => !to || !req.query.from || req.query.from <= to)
    .withMessage('To must be on or after from'),
  query('status').optional().isIn(['Present', 'Absent', 'Late', 'Excused'])
    .withMessage('Attendance status is invalid'),
  query('student_id').optional().isInt({ min: 1 })
    .withMessage('Student ID must be a positive integer')
];
