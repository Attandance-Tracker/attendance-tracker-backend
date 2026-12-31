'use strict';

function errorCode(status) {
  if (status === 400) return 'VALIDATION_ERROR';
  if (status === 401) return 'UNAUTHENTICATED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 413) return 'PAYLOAD_TOO_LARGE';
  if (status === 429) return 'RATE_LIMITED';
  return status >= 500 ? 'INTERNAL_ERROR' : `HTTP_${status}`;
}

function responseEnvelope(_req, res, next) {
  const sendJson = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 400) {
      const source = body?.error;
      const message = typeof source === 'string'
        ? source
        : source?.message || body?.message || 'The request could not be completed.';
      const details = body?.details || source?.details;
      return sendJson({
        success: false,
        error: {
          code: source?.code || body?.code || errorCode(res.statusCode),
          message,
          ...(details ? { details } : {})
        }
      });
    }
    if (body && typeof body === 'object' && body.success === true && Object.hasOwn(body, 'data')) {
      return sendJson(body);
    }
    return sendJson({ success: true, data: body });
  };
  next();
}

module.exports = responseEnvelope;
