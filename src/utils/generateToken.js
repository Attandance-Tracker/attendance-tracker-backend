const jwt = require('jsonwebtoken');

function generateToken(user) {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 characters');
  }

  return jwt.sign(
    { role: user.role, ver: Number(user.token_version || 0) },
    secret,
    {
      subject: String(user.id),
      expiresIn: process.env.JWT_EXPIRES_IN || '24h',
      issuer: 'attendance-tracker-api',
      audience: 'attendance-tracker-client',
      algorithm: 'HS256'
    }
  );
}

module.exports = generateToken;
