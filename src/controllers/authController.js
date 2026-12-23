const authService = require('../services/authService');
const asyncHandler = require('../utils/asyncHandler');

exports.login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body.username, req.body.password);
  if (!result) return res.status(401).json({ error: 'Invalid username/email or password' });
  return res.json(result);
});

exports.me = asyncHandler(async (req, res) => {
  const user = await authService.getUserById(req.user.id);
  if (!user) return res.status(401).json({ error: 'User account no longer exists' });
  return res.json({ user });
});

exports.logout = asyncHandler(async (req, res) => {
  await authService.logout(req.token);
  return res.status(204).end();
});
