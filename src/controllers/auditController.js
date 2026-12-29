const auditQueryService = require('../services/auditQueryService');
const asyncHandler = require('../utils/asyncHandler');

exports.list = asyncHandler(async (req, res) => res.json(await auditQueryService.list({
  actor: req.query.actor, action: req.query.action, entity: req.query.entity,
  from: req.query.from, to: req.query.to,
  page: Number(req.query.page || 1), limit: Number(req.query.limit || 50)
})));
