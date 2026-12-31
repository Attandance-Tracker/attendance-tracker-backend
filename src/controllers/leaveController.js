const leaveService = require('../services/leaveService');
const asyncHandler = require('../utils/asyncHandler');

exports.list = asyncHandler(async (req, res) => res.json(await leaveService.list(req.user, {
  page: Number(req.query.page || 1), limit: Number(req.query.limit || 20), status: req.query.status
})));

exports.create = asyncHandler(async (req, res) => res.status(201).json(await leaveService.create(req.user, req.body)));

exports.attach = asyncHandler(async (req, res) => {
  const type = String(req.get('content-type') || '').split(';')[0].toLowerCase();
  if (!['application/pdf', 'image/jpeg', 'image/png'].includes(type)) return res.status(400).json({ error: 'Attachment must be a PDF, JPG, or PNG file' });
  const encodedName = req.get('x-file-name') || 'attachment';
  let name;
  try { name = decodeURIComponent(encodedName); } catch { return res.status(400).json({ error: 'Attachment name is invalid' }); }
  name = name.replace(/[\\/\r\n\0]/g, '').slice(0, 255) || 'attachment';
  const saved = await leaveService.attachFile(req.user, req.params.id, { name, type, data: req.body });
  if (!saved) return res.status(404).json({ error: 'Leave request not found' });
  return res.status(204).end();
});

exports.download = asyncHandler(async (req, res) => {
  const file = await leaveService.readAttachment(req.user, req.params.id);
  if (!file?.attachment_data) return res.status(404).json({ error: 'Attachment not found' });
  const safeName = String(file.attachment_name || 'attachment').replace(/["\\\r\n]/g, '_');
  res.set({
    'Content-Type': file.attachment_type,
    'Content-Disposition': `attachment; filename="${safeName}"`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store'
  });
  return res.send(file.attachment_data);
});

exports.review = asyncHandler(async (req, res) => {
  const item = await leaveService.review(req.user, req.params.id, req.params.decision, req.body.review_note || '');
  if (!item) return res.status(404).json({ error: 'Leave request not found' });
  return res.json(item);
});

exports.remove = asyncHandler(async (req, res) => {
  const deleted = await leaveService.remove(req.user, req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Leave request not found' });
  return res.status(204).end();
});
