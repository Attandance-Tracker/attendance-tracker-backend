const express = require('express');
const { query } = require('express-validator');
const dashboardController = require('../controllers/dashboardController');
const authenticate = require('../middleware/authMiddleware');
const authorize = require('../middleware/roleMiddleware');
const validateRequest = require('../middleware/validateRequest');
const { isValidDate } = require('../validators/dateValidator');

const router = express.Router();

router.get(
  '/',
  authenticate,
  authorize('admin', 'teacher'),
  query('date').optional().custom(isValidDate)
    .withMessage('Date must be a valid YYYY-MM-DD date'),
  validateRequest,
  dashboardController.get
);

module.exports = router;
