const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const pool = require('../config/database');

function unauthorized(res) {
  return res.status(401).json({ error: 'Authentication required' });
}

async function authenticate(req, res, next) {
  const header = req.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return unauthorized(res);

  const token = match[1];
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    return next(new Error('JWT_SECRET must be configured with at least 32 characters'));
  }

  try {
    const payload = jwt.verify(token, secret, {
      issuer: 'attendance-tracker-api',
      audience: 'attendance-tracker-client'
    });
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const revoked = await pool.query(
      'SELECT 1 FROM revoked_tokens WHERE token_hash = $1 AND expires_at > NOW()',
      [tokenHash]
    );
    if (revoked.rowCount > 0) return unauthorized(res);

    req.user = { id: Number(payload.sub), role: payload.role };
    req.token = token;
    return next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return unauthorized(res);
    }
    return next(error);
  }
}

module.exports = authenticate;
