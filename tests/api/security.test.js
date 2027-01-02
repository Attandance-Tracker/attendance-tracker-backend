'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { api } = require('./helpers/client');
const { login } = require('./helpers/auth');
const { mountedRoutes } = require('../../scripts/list-routes');

function requestPath(route) {
  return route.path.replace(/^\/api/, '').replace(/:date/g, '2098-01-01').replace(/:[A-Za-z]+/g, '1');
}

function requiredRole(route) {
  const { method, path } = route;
  if (path.startsWith('/api/users') || path.startsWith('/api/settings') || path.startsWith('/api/audit-logs') || path.startsWith('/api/dashboard')) return 'admin';
  if (path.startsWith('/api/teachers')) {
    if (path.endsWith('/me')) return 'teacher';
    if (path === '/api/teachers') return 'admin';
    return 'staff';
  }
  if (path.startsWith('/api/enrollments')) return 'staff';
  if (path.startsWith('/api/classes')) {
    if (method === 'GET' && !path.endsWith('/students')) return null;
    return 'staff';
  }
  if (path.startsWith('/api/sessions')) return method === 'GET' && path === '/api/sessions' ? null : 'staff';
  if (path.startsWith('/api/leave')) {
    if (method === 'GET') return null;
    if (method === 'POST' || method === 'DELETE' || (method === 'PUT' && path.endsWith('/attachment'))) return 'student';
    if (method === 'PATCH') return 'staff';
    return null;
  }
  if (path.startsWith('/api/face')) {
    if (path.endsWith('/summary') || path.endsWith('/roster') || path.endsWith('/calibrate')) return 'admin';
    if (path.endsWith('/me')) return 'student';
    if (path.includes('/kiosk/')) return 'staff';
    if (method === 'DELETE') return 'admin';
    // Registration/status accept all three roles, so there is no forbidden
    // role to probe for those routes.
    return null;
  }
  if (path.startsWith('/api/students')) {
    // Photo routes permit each role but scope access to admins, assigned
    // teachers, or the student's own linked account in the service layer.
    if (path.endsWith('/photo')) return null;
    return method === 'GET' ? null : 'admin';
  }
  if (path.startsWith('/api/attendance')) {
    if (path.endsWith('/student-qr') && method === 'GET') return 'student';
    if (path.endsWith('/check-in/code') || path.endsWith('/check-in/qr')) return 'student';
    if (path.endsWith('/check-in/student-qr') || path.endsWith('/check-in/face/manual-confirm') || path.endsWith('/manual')) return 'staff';
    if (path.endsWith('/check-in/face')) return null;
    if (method === 'POST' && path === '/api/attendance') return 'admin';
    if (method === 'PUT') return 'staff';
    return null;
  }
  if (path.startsWith('/api/reports')) return path.endsWith('/student-dashboard') ? 'student' : 'staff';
  return null;
}

function disallowedRole(required) {
  if (required === 'admin') return 'student';
  if (required === 'student') return 'teacher';
  if (required === 'teacher') return 'student';
  if (required === 'staff') return 'student';
  if (required === 'student_admin') return 'teacher';
  return null;
}

test('security: every protected registered route rejects missing authentication', async () => {
  const protectedRoutes = mountedRoutes().filter((route) => route.path.startsWith('/api/')
    && !['/api/health'].includes(route.path)
    && !['/api/auth/login', '/api/auth/refresh', '/api/auth/forgot-password', '/api/auth/reset-password'].includes(route.path));
  const failures = [];
  for (const route of protectedRoutes) {
    const options = ['POST', 'PUT', 'PATCH'].includes(route.method) ? { body: {} } : {};
    const result = await api(route.method, requestPath(route), options);
    if (result.status !== 401) failures.push(`${route.method} ${route.path} returned ${result.status}`);
  }
  assert.equal(failures.length, 0, failures.join('\n'));
  assert.ok(protectedRoutes.length >= 70);
});

test('security: every protected registered route rejects a malformed bearer token', async () => {
  const protectedRoutes = mountedRoutes().filter((route) => route.path.startsWith('/api/')
    && !['/api/health'].includes(route.path)
    && !['/api/auth/login', '/api/auth/refresh', '/api/auth/forgot-password', '/api/auth/reset-password'].includes(route.path));
  const failures = [];
  for (const route of protectedRoutes) {
    const options = { token: 'TEST_malformed_bearer_token' };
    if (['POST', 'PUT', 'PATCH'].includes(route.method)) options.body = {};
    const result = await api(route.method, requestPath(route), options);
    if (result.status !== 401) failures.push(`${route.method} ${route.path} returned ${result.status}`);
  }
  assert.equal(failures.length, 0, failures.join('\n'));
});

test('security: constrained routes reject a role that is not allowed', async () => {
  const failures = [];
  for (const route of mountedRoutes()) {
    const required = requiredRole(route);
    const role = disallowedRole(required);
    if (!role) continue;
    const session = await login(role);
    const options = { token: session.token };
    if (['POST', 'PUT', 'PATCH'].includes(route.method)) options.body = {};
    const result = await api(route.method, requestPath(route), options);
    if (result.status !== 403) failures.push(`${route.method} ${route.path} with ${role} returned ${result.status}`);
  }
  assert.equal(failures.length, 0, failures.join('\n'));
});

test('security: bad token is rejected; injection input does not return 500 or disclose internals', async () => {
  const invalid = await api('GET', '/users', { token: 'TEST_not-a-real-token' });
  assert.equal(invalid.status, 401);
  const admin = await login('admin');
  const result = await api('GET', '/students', { token: admin.token, query: { search: "' OR 1=1 -- <script>" } });
  assert.ok(result.status < 500, JSON.stringify(result.body));
  const text = JSON.stringify(result.body);
  assert.doesNotMatch(text, /password_hash|service[_-]?role|stack trace|node_modules/i);
});

test('security: JWT verification rejects a token signed with a non-HS256 algorithm', async () => {
  const admin = await login('admin');
  const token = jwt.sign(
    { role: 'admin', ver: 0 },
    process.env.JWT_SECRET,
    {
      subject: String(admin.user.id),
      expiresIn: '1h',
      issuer: 'attendance-tracker-api',
      audience: 'attendance-tracker-client',
      algorithm: 'HS384'
    }
  );
  const response = await api('GET', '/auth/me', { token });
  assert.equal(response.status, 401);
});

test('security: CORS blocks an untrusted origin and Helmet headers are present', async () => {
  const trusted = await api('GET', '/health', { headers: { Origin: 'http://127.0.0.1:5500' } });
  assert.ok(trusted.headers.get('access-control-allow-origin'));
  const blocked = await api('GET', '/health', { headers: { Origin: 'http://evil.example' } });
  assert.equal(blocked.headers.get('access-control-allow-origin'), null);
  assert.ok(blocked.headers.get('x-content-type-options'));
});

test('security: 5 MB JSON body is rejected cleanly', async () => {
  const admin = await login('admin');
  const result = await api('POST', '/users/import', { token: admin.token, body: { rows: [], padding: 'x'.repeat(5 * 1024 * 1024) } });
  assert.equal(result.status, 413);
});

test('security: login rate limit activates after repeated wrong passwords', async () => {
  let result;
  for (let index = 0; index < 12; index += 1) {
    result = await api('POST', '/auth/login', { body: { username: 'TEST_RATE_LIMIT', password: 'TEST_wrong_password' } });
    if (result.status === 429) break;
  }
  assert.equal(result.status, 429);
});
