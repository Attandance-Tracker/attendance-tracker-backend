const bcrypt = require('bcrypt');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const pool = require('../config/database');
const generateToken = require('../utils/generateToken');

async function login(username, password) {
  const result = await pool.query(
    `SELECT id, username, email, password_hash, role
     FROM users WHERE username = $1 OR email = $1`,
    [username]
  );
  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) return null;

  return {
    token: generateToken(user),
    user: { id: user.id, username: user.username, email: user.email, role: user.role }
  };
}

async function logout(token) {
  const payload = jwt.decode(token);
  if (!payload || !payload.exp) return;

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(payload.exp * 1000);
  await pool.query(
    `INSERT INTO revoked_tokens (token_hash, expires_at)
     VALUES ($1, $2)
     ON CONFLICT (token_hash) DO NOTHING`,
    [tokenHash, expiresAt]
  );
}

async function getUserById(id) {
  const result = await pool.query(
    'SELECT id, username, email, role, created_at FROM users WHERE id = $1',
    [id]
  );
  return result.rows[0] || null;
}

module.exports = { login, logout, getUserById };
