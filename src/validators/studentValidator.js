const { body, param } = require('express-validator');

const optionalValue = { values: 'null' };

function studentFields(optional = false) {
  const studentId = body('student_id').trim().notEmpty().withMessage('Student ID is required')
    .isLength({ max: 50 }).withMessage('Student ID must be at most 50 characters');
  const fullName = body('full_name').trim().notEmpty().withMessage('Full name is required')
    .isLength({ max: 150 }).withMessage('Full name must be at most 150 characters');
  const gender = body('gender').isIn(['Male', 'Female', 'Other'])
    .withMessage('Gender must be Male, Female, or Other');
  const email = body('email').trim().isEmail().withMessage('Email must be valid')
    .isLength({ max: 254 }).withMessage('Email must be at most 254 characters');
  const phone = body('phone').trim().isLength({ max: 30 })
    .withMessage('Phone must be at most 30 characters');
  const fields = [
    studentId,
    fullName,
    gender.optional(optionalValue),
    email.optional(optionalValue),
    phone.optional(optionalValue)
  ];

  return optional
    ? fields.map((field) => field.optional(optionalValue))
    : fields;
}

exports.createStudentValidator = studentFields();
exports.updateStudentValidator = [
  param('id').isInt({ min: 1 }).withMessage('Student ID must be a positive integer'),
  body('student_id').custom((_, { req }) =>
    ['student_id', 'full_name', 'gender', 'email', 'phone']
      .some((field) => Object.prototype.hasOwnProperty.call(req.body || {}, field))
  ).withMessage('At least one student field is required'),
  ...studentFields(true)
];
exports.studentIdValidator = [
  param('id').isInt({ min: 1 }).withMessage('Student ID must be a positive integer')
];
