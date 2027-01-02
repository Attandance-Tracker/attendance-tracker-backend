const auditQueryService = require('../services/auditQueryService');
const asyncHandler = require('../utils/asyncHandler');

exports.list = asyncHandler(async (req, res) => res.json(await auditQueryService.list({
  actor: req.query.actor, action: req.query.action, entity: req.query.entity,
  from: req.query.from, to: req.query.to,
  page: Number(req.query.page || 1), limit: Number(req.query.limit || 50)
})));

exports.remove = asyncHandler(async (req, res) => {
  const deleted = await auditQueryService.remove(Number(req.params.id));
  if (!deleted) return res.status(404).json({ error: 'Audit log entry not found' });
  return res.status(204).end();
});

exports.clear = asyncHandler(async (_req, res) => {
  const deleted = await auditQueryService.clearAll();
  return res.json({ deleted });
});
