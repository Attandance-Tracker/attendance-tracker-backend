const sessionService = require('../services/sessionService');
const asyncHandler = require('../utils/asyncHandler');

exports.list = asyncHandler(async (req, res) => res.json(await sessionService.listSessions(req.user, {
  status: req.query.status, classId: req.query.class_id,
  page: Number(req.query.page || 1), limit: Number(req.query.limit || 100)
})));

exports.get = asyncHandler(async (req, res) => {
  const item = await sessionService.getSession(req.user, req.params.id);
  if (!item) return res.status(404).json({ error: 'Attendance session not found' });
  return res.json(item);
});

exports.roster = asyncHandler(async (req, res) => {
  const item = await sessionService.getRoster(req.user, req.params.id);
  if (!item) return res.status(404).json({ error: 'Attendance session not found' });
  return res.json(item);
});

exports.create = asyncHandler(async (req, res) => res.status(201).json(await sessionService.createSession(req.user, req.body)));

exports.update = asyncHandler(async (req, res) => {
  const item = await sessionService.updateSession(req.user, req.params.id, req.body);
  if (!item) return res.status(404).json({ error: 'Attendance session not found' });
  return res.json(item);
});

exports.start = asyncHandler(async (req, res) => {
  const item = await sessionService.startSession(req.user, req.params.id);
  if (!item) return res.status(404).json({ error: 'Attendance session not found' });
  return res.json(item);
});

exports.close = asyncHandler(async (req, res) => {
  const result = await sessionService.closeSession(req.user, req.params.id);
  if (!result) return res.status(404).json({ error: 'Attendance session not found' });
  if (req.path.endsWith('/close')) return res.json({ ...result.session.counts, total: result.total, present: result.present, late: result.late, absent: result.absent, excused: result.excused });
  return res.json(result.session);
});

exports.generateCode = asyncHandler(async (req, res) => {
  const result = await sessionService.generateCode(req.user, req.params.id);
  if (!result) return res.status(404).json({ error: 'Attendance session not found' });
  return res.json(result);
});

exports.rotateQr = asyncHandler(async (req, res) => {
  const result = await sessionService.rotateQr(req.user, req.params.id);
  if (!result) return res.status(404).json({ error: 'Attendance session not found' });
  return res.json(result);
});
