'use strict';

function createFailureRateLimiter({ windowMs, maxFailures, message, keyFn }) {
  const clients = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = keyFn ? keyFn(req, ip) : ip;
    let entry = clients.get(key);
    if (!entry || entry.resetAt <= now) entry = { failures: 0, resetAt: now + windowMs };
    if (entry.failures >= maxFailures) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      return res.status(429).json({ error: message });
    }
    clients.set(key, entry);
    res.once('finish', () => {
      if (res.statusCode === 401 || res.statusCode === 400) entry.failures += 1;
      else if (res.statusCode < 400) clients.delete(key);
      if (clients.size > 10_000) {
        for (const [clientKey, value] of clients) if (value.resetAt <= Date.now()) clients.delete(clientKey);
      }
    });
    return next();
  };
}

function createRequestRateLimiter({ windowMs, maxRequests, message, keyFn }) {
  const clients = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = keyFn ? keyFn(req, ip) : ip;
    let entry = clients.get(key);
    if (!entry || entry.resetAt <= now) entry = { requests: 0, resetAt: now + windowMs };
    if (entry.requests >= maxRequests) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      return res.status(429).json({ error: message });
    }
    entry.requests += 1;
    clients.set(key, entry);
    if (clients.size > 10_000) {
      for (const [clientKey, value] of clients) if (value.resetAt <= now) clients.delete(clientKey);
    }
    return next();
  };
}

const loginLimiter = createFailureRateLimiter({
  windowMs: 15 * 60_000,
  maxFailures: 5,
  message: 'Too many failed sign-in attempts. Try again later.',
  keyFn: (req, ip) => `${ip}:login:${String(req.body?.username || '').trim().toLowerCase()}`
});

const codeCheckInLimiter = createFailureRateLimiter({
  windowMs: 15 * 60_000,
  maxFailures: 5,
  message: 'Too many failed check-in attempts. Try again later.',
  keyFn: (req, ip) => `${ip}:checkin:${req.user?.id || 'unknown'}:${req.body?.session_id || 'unknown'}`
});

const faceCheckInLimiter = createRequestRateLimiter({
  windowMs: 60_000,
  maxRequests: 90,
  message: 'Too many face check-in requests. Wait a moment and try again.',
  keyFn: (req, ip) => `${ip}:face-checkin:${req.user?.id || 'unknown'}:${req.body?.session_id || 'unknown'}`
});

module.exports = { loginLimiter, codeCheckInLimiter, faceCheckInLimiter, createFailureRateLimiter, createRequestRateLimiter };
