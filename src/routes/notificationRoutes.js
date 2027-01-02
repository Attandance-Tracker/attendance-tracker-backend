const express = require('express');
const { param, query, validationResult } = require('express-validator');
const notificationController = require('../controllers/notificationController');
const authenticate = require('../middleware/authMiddleware');
const authorize = require('../middleware/roleMiddleware');

const router = express.Router();
function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Validation failed', details: errors.array().map(({ path, msg }) => ({ field: path, message: msg })) });
  return next();
}
router.use(authenticate, authorize('admin', 'teacher', 'student'));
router.get('/', query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 100 }), validate, notificationController.list);
router.patch('/read-all', notificationController.readAll);
router.delete('/', notificationController.removeAll);
router.patch('/:id/read', param('id').isInt({ min: 1 }), validate, notificationController.read);
router.delete('/:id', param('id').isInt({ min: 1 }), validate, notificationController.remove);

module.exports = router;
