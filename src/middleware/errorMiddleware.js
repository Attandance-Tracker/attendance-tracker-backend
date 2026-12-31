function notFound(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error.code === '23505') {
    return res.status(409).json({ error: 'A record with the supplied unique value already exists' });
  }
  if (error.code === '23503') {
    return res.status(409).json({ error: 'The record is referenced by another record' });
  }
  if (error.code === '23514') {
    return res.status(400).json({ error: 'The supplied value violates a database constraint' });
  }

  const status = Number.isInteger(error.status) ? error.status : 500;
  if (status >= 500) console.error(error);
  return res.status(status).json({
    ...(error.publicCode ? { code: error.publicCode } : {}),
    error: status >= 500 ? 'Internal server error' : error.message
  });
}

module.exports = { notFound, errorHandler };
