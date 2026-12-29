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
      audience: 'attendance-tracker-client',
      algorithms: ['HS256']
    });
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const [revoked, account] = await Promise.all([
      pool.query(
      'SELECT 1 FROM revoked_tokens WHERE token_hash = $1 AND expires_at > NOW()',
      [tokenHash]
      ),
      pool.query('SELECT role, is_active, token_version FROM users WHERE id = $1', [Number(payload.sub)])
    ]);
    if (revoked.rowCount > 0 || !account.rows[0]?.is_active
      || Number(payload.ver || 0) !== Number(account.rows[0]?.token_version || 0)) return unauthorized(res);

    req.user = { id: Number(payload.sub), role: account.rows[0].role };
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
