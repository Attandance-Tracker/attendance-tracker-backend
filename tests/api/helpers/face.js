'use strict';

const DIMENSION = 1024;

function atAngle(radians) {
  const embedding = Array(DIMENSION).fill(0);
  embedding[0] = Math.cos(radians);
  embedding[1] = Math.sin(radians);
  return embedding;
}

function base() { return atAngle(0); }
function near(radians = 0.12) { return atAngle(radians); }
function random() { return atAngle(Math.PI / 2); }
function quality() { return { face_score: 0.96, box: { width: 180, height: 220 }, source: 'test-fixture' }; }
function enrollmentSamples(embedding = base()) {
  const baseAngle = Math.atan2(embedding[1] || 0, embedding[0] || 1);
  return [-0.015, 0, 0.015].map((offset) => ({ embedding: atAngle(baseAngle + offset), quality: quality() }));
}

module.exports = { DIMENSION, base, near, random, quality, enrollmentSamples };
