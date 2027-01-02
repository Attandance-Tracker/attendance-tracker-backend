const notificationService = require('../services/notificationService');
const asyncHandler = require('../utils/asyncHandler');

exports.list = asyncHandler(async (req, res) => res.json(await notificationService.list(req.user.id, {
  page: Number(req.query.page || 1), limit: Number(req.query.limit || 30)
})));
exports.read = asyncHandler(async (req, res) => {
  const changed = await notificationService.markRead(req.user.id, req.params.id);
  if (!changed) return res.status(404).json({ error: 'Notification not found' });
  return res.status(204).end();
});
exports.readAll = asyncHandler(async (req, res) => res.json({ updated_count: await notificationService.markAllRead(req.user.id) }));
exports.remove = asyncHandler(async (req, res) => {
  const removed = await notificationService.remove(req.user.id, req.params.id);
  if (!removed) return res.status(404).json({ error: 'Notification not found' });
  return res.status(204).end();
});
exports.removeAll = asyncHandler(async (req, res) => res.json({ deleted_count: await notificationService.removeAll(req.user.id) }));
