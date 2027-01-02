const express = require('express');
const { param, query, validationResult } = require('express-validator');
const auditController = require('../controllers/auditController');
const authenticate = require('../middleware/authMiddleware');
const authorize = require('../middleware/roleMiddleware');
const { isValidDate } = require('../validators/dateValidator');

const router = express.Router();
function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Validation failed', details: errors.array().map(({ path, msg }) => ({ field: path, message: msg })) });
  if (req.query.from && req.query.to && req.query.to < req.query.from) return res.status(400).json({ error: 'The end date must be on or after the start date' });
  return next();
}
router.use(authenticate, authorize('admin'));
router.get('/',
  query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 200 }),
  query('from').optional().custom(isValidDate), query('to').optional().custom(isValidDate), validate,
  auditController.list);
router.delete('/:id', param('id').isInt({ min: 1 }), validate, auditController.remove);
router.delete('/', auditController.clear);

module.exports = router;
