const express = require('express');
const { body } = require('express-validator');
const authController = require('../controllers/authController');
const authenticate = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateRequest');
const { loginValidator } = require('../validators/authValidator');
const { loginLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.post('/login', loginLimiter, loginValidator, validateRequest, authController.login);
router.post('/refresh', body('refresh_token').isString().isLength({ min: 32, max: 200 }), validateRequest, authController.refresh);
router.post('/forgot-password', body('email').isEmail().normalizeEmail(), validateRequest, authController.forgotPassword);
router.post('/reset-password', body('access_token').isString().isLength({ min: 16, max: 4096 }), body('new_password').isString().isLength({ min: 8, max: 200 }), validateRequest, authController.resetPassword);
router.get('/me', authenticate, authController.me);
router.get('/me/avatar', authenticate, authController.readAvatar);
router.put('/me/avatar', authenticate, express.raw({ type: () => true, limit: '2mb' }), authController.uploadAvatar);
router.delete('/me/avatar', authenticate, authController.removeAvatar);
router.patch('/me', authenticate,
  body('full_name').optional().trim().isLength({ min: 1, max: 150 }),
  body('phone').optional({ values: 'null' }).isLength({ max: 30 }),
  body('language').optional().isIn(['en', 'km']), validateRequest, authController.updateMe);
router.put('/me/password', authenticate,
  body('current_password').isString().isLength({ min: 1, max: 200 }),
  body('new_password').isString().isLength({ min: 8, max: 200 }),
  body('new_password').custom((value, { req }) => value !== req.body.current_password),
  validateRequest, authController.changePassword);
router.post('/logout', authenticate, authController.logout);

module.exports = router;
