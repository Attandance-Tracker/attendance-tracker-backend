const { body } = require('express-validator');

exports.loginValidator = [
  body('username').trim().notEmpty().withMessage('Username is required'),
  body('password').isString().notEmpty().withMessage('Password is required')
];
