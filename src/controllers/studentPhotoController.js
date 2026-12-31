'use strict';

const studentPhotoService = require('../services/studentPhotoService');
const asyncHandler = require('../utils/asyncHandler');

exports.read = asyncHandler(async (req, res) => {
  const photo = await studentPhotoService.read(req.user, req.params.id);
  res.set('Cache-Control', 'private, no-store');
  return res.json(photo);
});

exports.update = asyncHandler(async (req, res) => {
  if (req.body.photo_consent !== true) {
    return res.status(400).json({ error: 'Photo consent is required before storing a student display photo' });
  }
  const result = await studentPhotoService.update(req.user, req.params.id, req.body.photo_base64);
  return res.json(result);
});

exports.remove = asyncHandler(async (req, res) => {
  const result = await studentPhotoService.remove(req.user, req.params.id);
  return res.json(result);
});
