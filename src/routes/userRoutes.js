const express = require('express');
const { body, validationResult } = require('express-validator');
const userController = require('../controllers/userController');
const authenticate = require('../middleware/authMiddleware');
const authorize = require('../middleware/roleMiddleware');

const router = express.Router();
router.get('/:id/avatar', authenticate, userController.idValidators, userController.readAvatar);
router.use(authenticate, authorize('admin'));

router.get('/', userController.listValidators, userController.list);
router.post('/import', body('rows').isArray({ max: 500 }), (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Validation failed', details: errors.array().map(({ path, msg }) => ({ field: path, message: msg })) });
  return next();
}, userController.import);
router.get('/:id', userController.idValidators, userController.get);
router.post('/', userController.createValidators, userController.create);
router.put('/:id', userController.updateValidators, userController.update);
router.patch('/:id', userController.statusValidators, userController.setActive);
router.delete('/:id', userController.idValidators, userController.remove);

module.exports = router;
