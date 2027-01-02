const settingsService = require('../services/settingsService');
const asyncHandler = require('../utils/asyncHandler');

exports.branding = asyncHandler(async (_req, res) => {
  const data = await settingsService.getSettings();
  return res.json({
    school_name: data?.school_name || 'Attendance Tracker',
    logo_url: data?.logo_url || null
  });
});

exports.get = asyncHandler(async (_req, res) => res.json(await settingsService.getSettings()));
exports.update = asyncHandler(async (req, res) => res.json(await settingsService.updateSettings(req.user, req.body)));
exports.holidays = asyncHandler(async (req, res) => res.json(await settingsService.listHolidays({ page: Number(req.query.page || 1), limit: Number(req.query.limit || 200) })));
exports.createHoliday = asyncHandler(async (req, res) => res.status(201).json(await settingsService.saveHoliday(req.user, req.body)));
exports.updateHoliday = asyncHandler(async (req, res) => {
  const result = await settingsService.saveHoliday(req.user, req.body, req.params.date);
  if (!result) return res.status(404).json({ error: 'Holiday not found' });
  return res.json(result);
});
exports.deleteHoliday = asyncHandler(async (req, res) => {
  const removed = await settingsService.removeHoliday(req.user, req.params.date);
  if (!removed) return res.status(404).json({ error: 'Holiday not found' });
  return res.status(204).end();
});
exports.importHolidays = asyncHandler(async (req, res) => res.json(await settingsService.importHolidays(req.user, req.body.rows)));
