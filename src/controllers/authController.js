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
  const { avatar_path: avatarPath, ...profile } = user;
  return res.json({ user: { ...profile, avatar_url: avatarPath ? '/auth/me/avatar' : null } });
});

exports.updateMe = asyncHandler(async (req, res) => {
  const user = await authService.updateProfile(req.user.id, req.body);
  if (!user) return res.status(404).json({ error: 'User account no longer exists' });
  const { avatar_path: avatarPath, ...profile } = user;
  return res.json({ user: { ...profile, avatar_url: avatarPath ? '/auth/me/avatar' : null } });
});

exports.uploadAvatar = asyncHandler(async (req, res) => {
  const contentType = String(req.get('content-type') || '').split(';')[0].toLowerCase();
  const user = await authService.saveAvatar(req.user.id, contentType, req.body);
  if (!user) return res.status(404).json({ error: 'User account no longer exists' });
  return res.status(204).end();
});

exports.readAvatar = asyncHandler(async (req, res) => {
  const avatar = await authService.readAvatar(req.user.id);
  if (!avatar) return res.status(404).json({ error: 'Avatar not found' });
  res.set({ 'Content-Type': avatar.contentType, 'Content-Length': String(avatar.data.length), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
  return res.send(avatar.data);
});

exports.removeAvatar = asyncHandler(async (req, res) => {
  const removed = await authService.removeAvatar(req.user.id);
  if (!removed) return res.status(404).json({ error: 'User account no longer exists' });
  return res.status(204).end();
});

exports.changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(req.user.id, req.body.current_password, req.body.new_password, req.token);
  return res.json({ changed: true });
});

exports.logout = asyncHandler(async (req, res) => {
  await authService.logout(req.token, req.body?.refresh_token);
  return res.status(204).end();
});

exports.refresh = asyncHandler(async (req, res) => {
  const session = await authService.rotateRefreshToken(req.body.refresh_token);
  return res.json(session);
});

exports.forgotPassword = asyncHandler(async (_req, res) => res.status(503).json({
  error: 'Password recovery email is not configured. Contact your school administrator.'
}));

exports.resetPassword = asyncHandler(async (_req, res) => res.status(503).json({
  error: 'Password reset links are not configured. Contact your school administrator.'
}));
