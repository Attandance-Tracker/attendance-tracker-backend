const express = require('express');
const { body, param, query, validationResult } = require('express-validator');
const settingsController = require('../controllers/settingsController');
const authenticate = require('../middleware/authMiddleware');
const authorize = require('../middleware/roleMiddleware');
const { isValidDate } = require('../validators/dateValidator');

const router = express.Router();
function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Validation failed', details: errors.array().map(({ path, msg }) => ({ field: path, message: msg })) });
  return next();
}
const holidayFields = [body('date').custom(isValidDate), body('name').trim().isLength({ min: 1, max: 160 }), validate];
router.get('/branding', settingsController.branding);
router.use(authenticate, authorize('admin'));
router.get('/', settingsController.get);
router.put('/',
  body('school_name').trim().isLength({ min: 1, max: 160 }),
  body('late_after_minutes_default').isInt({ min: 0, max: 240 }),
  body('min_attendance_rate').isFloat({ min: 0, max: 100 }),
  body('face_match_threshold').isFloat({ min: 0, max: 1 }),
  body('face_match_margin').optional().isFloat({ min: 0, max: 1 }),
  body('consecutive_absence_alert').isInt({ min: 1, max: 365 }),
  body('geofence_enabled').isBoolean(), body('email_notifications_enabled').isBoolean(),
  body('geofence_lat').optional({ values: 'falsy' }).isFloat({ min: -90, max: 90 }),
  body('geofence_lng').optional({ values: 'falsy' }).isFloat({ min: -180, max: 180 }),
  body('geofence_radius_m').optional({ values: 'falsy' }).isInt({ min: 10, max: 100000 }),
  body('logo_data').optional().isString(), validate, settingsController.update);
router.get('/holidays', query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 500 }), validate, settingsController.holidays);
router.post('/holidays', holidayFields, settingsController.createHoliday);
router.post('/holidays/import', body('rows').isArray({ max: 500 }), validate, settingsController.importHolidays);
router.put('/holidays/:date', param('date').custom(isValidDate), ...holidayFields, settingsController.updateHoliday);
router.delete('/holidays/:date', param('date').custom(isValidDate), validate, settingsController.deleteHoliday);

module.exports = router;
