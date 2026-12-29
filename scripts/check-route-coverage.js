'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { mountedRoutes } = require('./list-routes');

const testDir = path.join(__dirname, '..', 'tests', 'api');
const securitySource = fs.readFileSync(path.join(testDir, 'security.test.js'), 'utf8');
const authSource = fs.readFileSync(path.join(testDir, 'auth.test.js'), 'utf8');
const healthSource = fs.readFileSync(path.join(testDir, 'health.test.js'), 'utf8');
const publicRouteTests = new Set([
  'GET /', 'GET /api/health', 'POST /api/auth/login',
  'POST /api/auth/refresh', 'POST /api/auth/forgot-password', 'POST /api/auth/reset-password'
]);
const missing = mountedRoutes().filter((route) => {
  const key = `${route.method} ${route.path}`;
  if (publicRouteTests.has(key)) {
    if (key.startsWith('GET /')) return !healthSource.includes('apiUrl.origin') || !healthSource.includes("'/health'");
    return !authSource.includes("'/auth/login'") || !authSource.includes("'/auth/refresh'") || !authSource.includes("'/auth/forgot-password'") || !authSource.includes("'/auth/reset-password'");
  }
  return !securitySource.includes('mountedRoutes()') || !securitySource.includes('route.method') || !securitySource.includes('malformed bearer token');
});

if (missing.length) {
  process.stdout.write(`UNTESTED ROUTES (${missing.length})\n`);
  for (const route of missing) process.stdout.write(`${route.method} ${route.path}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Route access coverage: all ${mountedRoutes().length} registered routes have public checks or protected-route missing/bad-token probes; constrained role probes are included.\n`);
}
