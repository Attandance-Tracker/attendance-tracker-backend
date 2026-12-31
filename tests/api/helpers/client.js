'use strict';

const { apiUrl } = require('./config');
const fs = require('node:fs');

async function api(method, route, options = {}) {
  const url = new URL(route.replace(/^\//, ''), `${apiUrl.toString().replace(/\/$/, '')}/`);
  for (const [key, value] of Object.entries(options.query || {})) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  const headers = { Accept: 'application/json', ...(options.headers || {}) };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  let body;
  if (options.raw !== undefined) body = options.raw;
  else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  const started = performance.now();
  const response = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(10_000) });
  const text = await response.text();
  let parsed = text;
  try { parsed = text ? JSON.parse(text) : null; } catch { /* binary/text endpoints intentionally stay text */ }
  const result = {
    status: response.status,
    body: parsed?.success === true && Object.hasOwn(parsed, 'data') ? parsed.data : parsed,
    envelope: parsed,
    ms: Math.round(performance.now() - started),
    headers: response.headers,
    url: url.toString()
  };
  if (process.env.API_METRICS_FILE) {
    fs.appendFileSync(process.env.API_METRICS_FILE, `${JSON.stringify({ method, route, status: result.status, ms: result.ms })}\n`);
  }
  return result;
}

module.exports = { api };
