'use strict';

const pool = require('../config/database');
const faceCrypto = require('./faceCrypto');

const HUMAN_MODEL = 'human-faceres';
const HUMAN_DIMENSION = 1024;
const classCache = new Map();

function normalizeEmbedding(embedding) {
  if (!Array.isArray(embedding) || embedding.length !== HUMAN_DIMENSION || !embedding.every(Number.isFinite)) return null;
  const norm = Math.hypot(...embedding);
  if (!Number.isFinite(norm) || norm === 0) return null;
  return Array.from(embedding, (value) => value / norm);
}

function cosineSimilarity(left, right) {
  if (left.length !== right.length || left.length !== HUMAN_DIMENSION) return -1;
  let score = 0;
  for (let index = 0; index < left.length; index += 1) score += left[index] * right[index];
  return Math.max(-1, Math.min(1, score));
}

function decodeCredential(row) {
  if (row.model !== HUMAN_MODEL || Number(row.dim) !== HUMAN_DIMENSION) return null;
  const stored = row.embedding_enc
    ? faceCrypto.decryptJson(row.embedding_enc)
    : (Array.isArray(row.descriptors) ? row.descriptors : JSON.parse(row.descriptors || '[]'));
  if (!Array.isArray(stored)) return null;
  const embeddings = stored.map((sample) => normalizeEmbedding(Array.isArray(sample) ? sample : sample?.embedding)).filter(Boolean);
  if (!embeddings.length) return null;
  return {
    id: Number(row.id),
    student_code: row.student_code,
    full_name: row.full_name,
    has_photo: row.has_photo === true,
    embeddings
  };
}

async function loadClassCandidates(classId) {
  const result = await pool.query(
    `SELECT s.id, s.student_id AS student_code, s.full_name,
            EXISTS(SELECT 1 FROM student_photos sp WHERE sp.student_id=s.id) AS has_photo,
            fc.model, fc.dim, fc.descriptors, fc.embedding_enc
     FROM class_enrollments ce
     JOIN students s ON s.id=ce.student_id
     LEFT JOIN users u ON u.id=s.user_id
     JOIN face_credentials fc ON fc.student_id=s.id
     WHERE ce.class_id=$1 AND (u.id IS NULL OR u.is_active=TRUE) AND fc.model=$2 AND fc.dim=$3
     ORDER BY s.id`,
    [classId, HUMAN_MODEL, HUMAN_DIMENSION]
  );
  return result.rows.map(decodeCredential).filter(Boolean);
}

async function getClassCandidates(classId) {
  const key = String(classId);
  if (!classCache.has(key)) {
    const loading = loadClassCandidates(classId).catch((error) => {
      classCache.delete(key);
      throw error;
    });
    classCache.set(key, loading);
  }
  return classCache.get(key);
}

function matchEmbedding(embedding, candidates, { threshold = 0.45, margin = 0.05 } = {}) {
  const query = normalizeEmbedding(embedding);
  if (!query) return { matched: false, reason: 'INVALID_EMBEDDING', bestScore: null, secondBestScore: null };
  const ranked = candidates.map((candidate) => ({
    candidate,
    score: Math.max(...candidate.embeddings.map((sample) => cosineSimilarity(query, sample)))
  })).sort((left, right) => right.score - left.score);

  if (!ranked.length) return { matched: false, reason: 'NO_ENROLLED_FACES', bestScore: null, secondBestScore: null };
  const best = ranked[0];
  const secondBestScore = ranked.length > 1 ? ranked[1].score : null;
  if (best.score < Number(threshold)) {
    return { matched: false, reason: 'NO_MATCH', bestScore: best.score, secondBestScore };
  }
  if (ranked.length > 1 && best.score - secondBestScore < Number(margin)) {
    return { matched: false, reason: 'AMBIGUOUS_MATCH', bestScore: best.score, secondBestScore };
  }
  return { matched: true, candidate: best.candidate, bestScore: best.score, secondBestScore };
}

function clearClassCache(classId) {
  if (classId === undefined || classId === null) classCache.clear();
  else classCache.delete(String(classId));
}

module.exports = {
  HUMAN_MODEL,
  HUMAN_DIMENSION,
  normalizeEmbedding,
  cosineSimilarity,
  matchEmbedding,
  getClassCandidates,
  clearClassCache
};
