const faceService = require('../services/faceService');
const asyncHandler = require('../utils/asyncHandler');

exports.status = asyncHandler(async (req, res) => res.json(await faceService.status(req.user, req.query.student_id)));
exports.summary = asyncHandler(async (req, res) => res.json(await faceService.summary(req.user)));
exports.roster = asyncHandler(async (req, res) => res.json(await faceService.roster(req.user, {
  search: req.query.search,
  studentId: req.query.student_id,
  classId: req.query.class_id,
  isActive: req.query.is_active,
  faceStatus: req.query.face_status,
  page: Number(req.query.page || 1),
  limit: Number(req.query.limit || 25)
})));
exports.register = asyncHandler(async (req, res) => res.status(201).json(await faceService.register(req.user, req.body)));
exports.calibrate = asyncHandler(async (req, res) => res.json(await faceService.calibrate(req.user, req.body)));
exports.removeMe = asyncHandler(async (req, res) => res.json(await faceService.remove(req.user)));
exports.removeStudent = asyncHandler(async (req, res) => res.json(await faceService.remove(req.user, req.params.studentId)));
exports.challenge = asyncHandler(async (req, res) => res.json(await faceService.createChallenge(req.user, req.body.session_id)));
exports.checkIn = asyncHandler(async (req, res) => res.json(await faceService.checkIn(req.user, req.body)));
exports.verifyKioskPin = asyncHandler(async (req, res) => {
  await faceService.verifyKioskPin(req.user, req.body.pin);
  return res.json({ verified: true });
});
