const classService = require('../services/classService');
const asyncHandler = require('../utils/asyncHandler');

exports.list = asyncHandler(async (req, res) => res.json(await classService.listClasses(req.user, {
  search: req.query.search, page: Number(req.query.page || 1), limit: Number(req.query.limit || 25)
})));

exports.get = asyncHandler(async (req, res) => {
  const item = await classService.getClass(req.params.id, req.user);
  if (!item) return res.status(404).json({ error: 'Class not found' });
  return res.json(item);
});

exports.create = asyncHandler(async (req, res) => res.status(201).json(await classService.createClass(req.user, req.body)));

exports.update = asyncHandler(async (req, res) => {
  const item = await classService.updateClass(req.user, req.params.id, req.body);
  if (!item) return res.status(404).json({ error: 'Class not found' });
  return res.json(item);
});

exports.archive = asyncHandler(async (req, res) => {
  const archived = await classService.archiveClass(req.user, req.params.id);
  if (!archived) return res.status(404).json({ error: 'Class not found' });
  return res.status(204).end();
});

exports.remove = asyncHandler(async (req, res) => {
  const deleted = await classService.deleteClass(req.user, req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Class not found' });
  return res.status(204).end();
});

exports.students = asyncHandler(async (req, res) => {
  const result = await classService.listClassStudents(req.user, req.params.id, {
    membership: req.query.membership || 'enrolled', search: req.query.search,
    page: Number(req.query.page || 1), limit: Number(req.query.limit || 100)
  });
  if (!result) return res.status(404).json({ error: 'Class not found' });
  return res.json(result);
});

exports.enroll = asyncHandler(async (req, res) => res.status(201).json(await classService.enroll(req.user, req.body.class_id, req.body.student_ids)));

exports.removeEnrollment = asyncHandler(async (req, res) => {
  const removed = await classService.removeEnrollment(req.user, req.params.classId, req.params.studentId);
  if (!removed) return res.status(404).json({ error: 'Enrollment not found' });
  return res.status(204).end();
});

exports.importEnrollments = asyncHandler(async (req, res) => res.json(await classService.importEnrollments(req.user, req.body.class_id, req.body.rows)));
exports.listEnrollments = asyncHandler(async (req, res) => res.json(await classService.listEnrollments(req.user)));
