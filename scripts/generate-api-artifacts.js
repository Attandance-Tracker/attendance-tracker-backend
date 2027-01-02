'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { mountedRoutes } = require('./list-routes');

const root = path.join(__dirname, '..');
const outputDir = path.join(root, 'api-tests');
const reportDir = path.join(root, 'reports');
fs.mkdirSync(outputDir, { recursive: true });
fs.mkdirSync(reportDir, { recursive: true });

function access(route) {
  const { method, path: routePath } = route;
  if (routePath === '/' || routePath === '/api/health' || ['/api/auth/login', '/api/auth/refresh', '/api/auth/forgot-password', '/api/auth/reset-password'].includes(routePath)) return 'Public';
  if (routePath.startsWith('/api/auth/')) return 'Authenticated user';
  if (routePath.startsWith('/api/teachers')) {
    if (routePath.endsWith('/me')) return 'Teacher (own profile)';
    if (routePath === '/api/teachers') return 'Admin';
    return 'Admin, teacher (own profile enforced)';
  }
  if (routePath.startsWith('/api/users') || routePath.startsWith('/api/settings') || routePath.startsWith('/api/audit-logs')) return 'Admin';
  if (routePath.startsWith('/api/dashboard')) return 'Admin, teacher (own classes)';
  if (routePath.startsWith('/api/enrollments')) return 'Admin, teacher (class ownership enforced)';
  if (routePath.startsWith('/api/classes')) {
    if (routePath.endsWith('/students')) return 'Admin, assigned teacher';
    if (method === 'GET') return 'Admin, teacher (own classes), student (enrolled classes)';
    return 'Admin, assigned teacher';
  }
  if (routePath.startsWith('/api/sessions')) return method === 'GET' && routePath === '/api/sessions' ? 'Admin, teacher, student (enrolled classes)' : 'Admin, assigned teacher';
  if (routePath.startsWith('/api/leave')) {
    if (method === 'POST' || method === 'DELETE' || (method === 'PUT' && routePath.endsWith('/attachment'))) return 'Student (own request)';
    if (method === 'PATCH') return 'Admin, assigned teacher';
    return 'Admin, teacher (assigned class), student (own request)';
  }
  if (routePath.startsWith('/api/notifications')) return 'Authenticated user (own notifications)';
  if (routePath.startsWith('/api/face')) {
    if (routePath.endsWith('/summary') || routePath.endsWith('/roster') || routePath.endsWith('/calibrate')) return 'Admin';
    if (routePath.endsWith('/status') || routePath.endsWith('/register')) return 'Admin, teacher, student';
    if (routePath.endsWith('/me')) return 'Student (own data)';
    if (routePath.includes('/kiosk/')) return 'Admin, teacher';
    if (/^DELETE/.test(method)) return 'Admin';
    return 'Admin, teacher, student';
  }
  if (routePath.startsWith('/api/students')) return method === 'GET' ? 'Admin, teacher, student (own detail enforced)' : 'Admin';
  if (routePath.startsWith('/api/attendance')) {
    if (routePath.endsWith('/student-qr') && method === 'GET') return 'Student';
    if (routePath.includes('/check-in/code') || routePath.includes('/check-in/qr')) return 'Student';
    if (routePath.includes('/check-in/face/manual-confirm') || routePath.includes('/check-in/student-qr') || routePath.endsWith('/manual')) return 'Admin, teacher';
    if (routePath.includes('/check-in/face')) return 'Admin, teacher, student';
    if (method === 'PUT') return 'Admin, assigned teacher';
    if (method === 'POST' && routePath === '/api/attendance') return 'Admin';
    return 'Admin, teacher, student (records role-scoped)';
  }
  if (routePath.startsWith('/api/reports')) return routePath.endsWith('/student-dashboard') ? 'Student' : 'Admin, teacher (own classes)';
  return 'See route middleware';
}

function queryFor(route) {
  if (route.path === '/api/teachers') return 'search, page, limit';
  if (route.path === '/api/users' || route.path === '/api/classes' || route.path === '/api/students') return 'search, page, limit (plus role/status or class filters where supported)';
  if (route.path === '/api/sessions') return 'status, class_id, page, limit';
  if (route.path === '/api/leave' || route.path === '/api/notifications' || route.path === '/api/settings/holidays') return 'page, limit (leave also status)';
  if (route.path === '/api/audit-logs') return 'page, limit, from, to';
  if (route.path === '/api/reports' || route.path === '/api/reports/export' || route.path.startsWith('/api/reports/student/')) return 'date or from, to';
  if (route.path === '/api/dashboard') return 'date';
  if (route.path === '/api/reports/monthly-sheet') return 'class_id, month (YYYY-MM)';
  if (route.path === '/api/attendance' || route.path === '/api/attendance/history') return 'student_id, session_id, from, to, status, page, limit';
  if (route.path === '/api/face/status') return 'student_id';
  if (route.path === '/api/face/roster') return 'search, class_id, is_active, face_status, page, limit';
  return '—';
}

function bodyFor(route) {
  const p = route.path;
  if (route.method === 'GET' || route.method === 'DELETE') return '—';
  if (p === '/api/auth/login') return '{ "username": "{{username}}", "password": "{{password}}" }';
  if (p === '/api/auth/refresh') return '{ "refresh_token": "{{refreshToken}}" }';
  if (p === '/api/auth/logout') return '{ "refresh_token": "{{refreshToken}}" }';
  if (p === '/api/auth/me/password') return '{ "current_password": "{{password}}", "new_password": "TEST_new_password_1234" }';
  if (p === '/api/auth/me/avatar' && route.method === 'PUT') return '(raw PNG/JPG/WebP image body, maximum 2 MB)';
  if (p === '/api/auth/forgot-password') return '{ "email": "{{email}}" }';
  if (p === '/api/auth/reset-password') return '{ "access_token": "{{resetToken}}", "new_password": "TEST_password_1234" }';
  if (p === '/api/users') return '{ "full_name": "TEST_User", "email": "test-new@example.invalid", "password": "TEST_password_1234", "role": "teacher" }';
  if (p === '/api/users/import') return '{ "rows": [{ "full_name": "TEST_User", "email": "test-import@example.invalid", "password": "TEST_password_1234", "role": "teacher" }] }';
  if (p === '/api/users/:id') return route.method === 'PATCH' ? '{ "is_active": false }' : '{ "full_name": "TEST_User_Updated" }';
  if (p === '/api/classes') return '{ "name": "TEST_Class", "subject": "TEST_Subject", "term": "TEST_Term", "teacher_id": "{{teacherId}}", "schedule": { "days": [] } }';
  if (p === '/api/classes/:id') return '{ "room": "TEST_Room" }';
  if (p === '/api/enrollments') return '{ "class_id": "{{classId}}", "student_ids": ["{{studentId}}"] }';
  if (p === '/api/enrollments/import') return '{ "class_id": "{{classId}}", "rows": [{ "student_code": "TEST_STUDENT_001" }] }';
  if (p === '/api/sessions') return '{ "class_id": "{{classId}}", "start_time": "2098-01-01T09:00:00Z", "end_time": "2098-01-01T10:00:00Z", "methods_enabled": ["manual", "code", "qr", "face"] }';
  if (p === '/api/sessions/:id') return '{ "late_after_minutes": 10 }';
  if (p === '/api/attendance/check-in/code') return '{ "code": "K7M4PX" }';
  if (p === '/api/attendance/check-in/qr') return '{ "token": "{{qrToken}}" }';
  if (p === '/api/attendance/check-in/student-qr') return '{ "session_id": "{{sessionId}}", "token": "{{studentQrToken}}" }';
  if (p === '/api/attendance/check-in/face') return '{ "session_id": "{{sessionId}}", "embedding": [1024 normalized finite numbers], "model": "human-faceres", "liveness": { "real": 0.99, "live": 0.99 }, "mode": "class" }';
  if (p === '/api/attendance/check-in/face/manual-confirm') return '{ "session_id": "{{sessionId}}", "student_id": "{{studentId}}" }';
  if (p === '/api/attendance/manual') return '{ "session_id": "{{sessionId}}", "records": [{ "student_id": "{{studentId}}", "status": "P", "note": "TEST_manual" }] }';
  if (p === '/api/attendance') return '{ "student_id": "{{studentId}}", "attendance_date": "2098-01-01", "status": "P" }';
  if (p === '/api/attendance/:id') return '{ "status": "T", "reason": "TEST_correction" }';
  if (p === '/api/leave') return '{ "class_id": "{{classId}}", "start_date": "2098-01-01", "end_date": "2098-01-01", "reason": "TEST_leave" }';
  if (p === '/api/leave/:id/:decision') return '{ "review_note": "TEST_review" }';
  if (p === '/api/leave/:id/attachment') return '(raw PDF/JPG/PNG body; X-File-Name header)';
  if (p === '/api/settings') return '{ "school_name": "TEST_School", "late_after_minutes_default": 10, "min_attendance_rate": 75, "face_match_threshold": 0.55, "consecutive_absence_alert": 3, "geofence_enabled": false, "email_notifications_enabled": false }';
  if (p === '/api/settings/holidays' || p === '/api/settings/holidays/:date') return '{ "date": "2098-01-01", "name": "TEST_Holiday" }';
  if (p === '/api/settings/holidays/import') return '{ "rows": [{ "date": "2098-01-01", "name": "TEST_Holiday" }] }';
  if (p === '/api/face/register') return '{ "consent": true, "student_id": "{{studentId}}", "model": "human-faceres", "samples": [{ "embedding": [1024 normalized finite numbers], "quality": {} }, { "embedding": [1024 normalized finite numbers], "quality": {} }, { "embedding": [1024 normalized finite numbers], "quality": {} }] }';
  if (p === '/api/face/calibrate') return '{ "class_id": "{{classId}}", "samples": [{ "student_id": "{{studentId}}", "embedding": [1024 normalized finite numbers] }, { "student_id": "{{studentId}}", "embedding": [1024 normalized finite numbers] }] }';
  if (p === '/api/face/challenges') return '{ "session_id": "{{sessionId}}" }';
  if (p === '/api/face/kiosk/verify-pin') return '{ "pin": "{{kioskPin}}" }';
  if (p === '/api/dashboard') return '—';
  if (p === '/api/classes/:id/students') return '—';
  if (p === '/api/enrollments/:classId/:studentId') return '—';
  if (p === '/api/notifications/read-all' || p.endsWith('/read')) return '—';
  return '{}';
}

function responseFor(route) {
  const p = route.path;
  if (p === '/' || p === '/api/health') return p === '/' ? 'HTML status page' : '{ status, database }';
  if (p.endsWith('/export')) return 'text/csv attachment';
  if (p.endsWith('/attachment') && route.method === 'GET') return 'binary attachment';
  if (route.method === 'DELETE' || (route.method === 'POST' && p.endsWith('/logout')) || (route.method === 'PUT' && p.endsWith('/attachment'))) return '204 No Content (expected)';
  if (p === '/api/auth/login' || p === '/api/auth/refresh') return '{ success: true, data: { token, refresh_token, user } }';
  if (p === '/api/auth/me') return '{ success: true, data: { user } }';
  if (p === '/api/auth/me/avatar' && route.method === 'GET') return 'private image bytes; Authorization required';
  if (p === '/api/auth/me/avatar' && route.method === 'PUT') return '204 No Content (PNG/JPG/WebP bytes, up to 2 MB)';
  if (['/api/auth/forgot-password', '/api/auth/reset-password'].includes(p)) return '503 stub: { error }';
  if (p === '/api/teachers/me' || p === '/api/teachers/:id') return '{ teacher }';
  if (p === '/api/teachers') return '{ items, total, page, limit, total_pages }';
  if (p === '/api/attendance') return '{ attendance }';
  if (p === '/api/attendance/manual') return '{ records }';
  if (p === '/api/attendance/check-in/face') return '{ student, status: "Present" | "Late", checked_in_at, score, alreadyCheckedIn }';
  if (p === '/api/attendance/check-in/face/manual-confirm') return '{ student, status, checked_in_at, alreadyCheckedIn }';
  if (p === '/api/face/calibrate') return '{ sample_count, scores, same_scores, different_scores, suggested_threshold, false_matches }';
  return 'JSON response envelope: { success: true, data } or { success: false, error }';
}

function roleToken(route) {
  if (['/api/auth/login', '/api/auth/refresh', '/api/auth/forgot-password', '/api/auth/reset-password'].includes(route.path)) return '';
  if (route.path.startsWith('/api/auth/')) return 'token';
  if (route.path === '/api/teachers/me') return 'teacherToken';
  if (route.path.startsWith('/api/teachers')) return 'token';
  if (route.path.includes('/student-dashboard') || route.path.endsWith('/check-in/code') || route.path.endsWith('/check-in/qr') || route.path === '/api/attendance/student-qr') return 'studentToken';
  if (route.path.startsWith('/api/leave') && (route.method === 'POST' || route.method === 'DELETE' || route.path.endsWith('/attachment'))) return 'studentToken';
  if (route.path.startsWith('/api/sessions') || route.path.startsWith('/api/attendance') || route.path.startsWith('/api/classes') || route.path.startsWith('/api/enrollments')) return 'teacherToken';
  return 'token';
}

function restPath(route) {
  return route.path.replace(/^\/api/, '').replace(/:classId/g, '{{classId}}').replace(/:studentId/g, '{{studentId}}').replace(/:date/g, '{{date}}').replace(/:decision/g, '{{decision}}').replace(/:id/g, '{{id}}');
}

const routes = mountedRoutes();
const markdownRows = routes.map((route) => {
  const input = route.method === 'GET' ? queryFor(route) : bodyFor(route);
  return `| ${route.method} | \`${route.path}\` | ${access(route)} | ${['/api/auth/forgot-password', '/api/auth/reset-password'].includes(route.path) ? 'Stub (503)' : 'Implemented route'} | ${input.replace(/\|/g, '\\|')} | ${responseFor(route)} |`;
}).join('\n');
fs.writeFileSync(path.join(reportDir, 'route-inventory.md'), `# Registered API Route Inventory\n\nGenerated from the Express router stack. “Implemented route” means a controller is mounted; it does not certify the feature works. Role restrictions and response notes are inferred from the mounted route/controller code.\n\n| METHOD | PATH | WHO CAN CALL | IMPLEMENTED OR STUB | BODY / QUERY | RESPONSE |\n|---|---|---|---|---|---|\n${markdownRows}\n`);

const requests = routes.map((route, index) => {
  const url = route.path === '/' ? '{{apiOrigin}}/' : `{{apiUrl}}${restPath(route)}`;
  const upload = (route.path.endsWith('/attachment') || route.path === '/api/auth/me/avatar') && route.method === 'PUT';
  const uploadType = route.path.endsWith('/attachment') ? 'application/pdf' : 'image/png';
  const headers = route.method === 'GET' || route.method === 'DELETE' ? [] : [{ name: 'Content-Type', value: upload ? uploadType : 'application/json' }];
  if (route.method !== 'GET' && route.method !== 'DELETE' && !upload) headers.push({ name: 'Accept', value: 'application/json' });
  if (route.path.endsWith('/attachment') && upload) headers.push({ name: 'X-File-Name', value: 'TEST_attachment.pdf' });
  const body = bodyFor(route);
  return {
    name: `${String(index + 1).padStart(2, '0')} ${route.method} ${route.path}`,
    request: {
      method: route.method, header: headers,
      auth: roleToken(route) ? { type: 'bearer', bearer: [{ key: 'token', value: `{{${roleToken(route)}}}`, type: 'string' }] } : { type: 'noauth' },
      url: { raw: url, host: [route.path === '/' ? '{{apiOrigin}}' : '{{apiUrl}}'], path: restPath(route).replace(/^\//, '').split('/'), query: [] },
      ...(body !== '—' ? { body: { mode: 'raw', raw: upload ? (route.path.endsWith('/attachment') ? '%PDF-1.4 TEST attachment body' : 'Replace with PNG bytes') : body.startsWith('{') ? body : '{}' } } : {})
    },
    response: []
  };
});

const collection = {
  info: { name: 'Attendance Tracker API', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json', description: 'Generated from every registered Express route. Login requests save the returned bearer token.' },
  event: [{ listen: 'test', script: { type: 'text/javascript', exec: [
    'if (pm.request.url.toString().includes("/auth/login") && pm.response.code === 200) {',
    '  const payload = pm.response.json();',
    '  pm.environment.set("token", payload.data?.token || payload.token || "");',
    '  pm.environment.set("refreshToken", payload.data?.refresh_token || payload.refresh_token || "");',
    '}'
  ] } }],
  variable: [{ key: 'apiUrl', value: 'http://127.0.0.1:5000/api' }, { key: 'apiOrigin', value: 'http://127.0.0.1:5000' }, { key: 'token', value: '' }, { key: 'teacherToken', value: '' }, { key: 'studentToken', value: '' }, { key: 'refreshToken', value: '' }],
  item: requests
};
fs.writeFileSync(path.join(outputDir, 'attendance.postman_collection.json'), `${JSON.stringify(collection, null, 2)}\n`);

const environment = {
  id: 'attendance-tracker-local-test', name: 'Attendance Tracker Local Test', _postman_variable_scope: 'environment', _postman_exported_at: new Date().toISOString(), _postman_exported_using: 'Postman/11',
  values: [
    ['apiUrl', 'http://127.0.0.1:5000/api'], ['apiOrigin', 'http://127.0.0.1:5000'], ['token', ''], ['teacherToken', ''], ['studentToken', ''], ['refreshToken', ''],
    ['username', 'TEST_ADMIN'], ['password', ''], ['email', ''], ['classId', ''], ['studentId', ''], ['sessionId', ''], ['id', ''], ['date', '2098-01-01'], ['decision', 'approve'], ['qrToken', ''], ['studentQrToken', ''], ['resetToken', ''], ['kioskPin', '']
  ].map(([key, value]) => ({ key, value, enabled: true, type: 'default' }))
};
fs.writeFileSync(path.join(outputDir, 'attendance.postman_environment.json'), `${JSON.stringify(environment, null, 2)}\n`);

const httpLines = ['@apiUrl = http://127.0.0.1:5000/api', '@apiOrigin = http://127.0.0.1:5000', '@token = paste-bearer-token-here', '@teacherToken = paste-teacher-token-here', '@studentToken = paste-student-token-here', '@refreshToken = paste-refresh-token-here', '@classId = 1', '@studentId = 1', '@sessionId = 1', '@id = 1', '@date = 2098-01-01', '@decision = approve', '@qrToken = paste-qr-token-here', '@studentQrToken = paste-student-qr-token-here', '@resetToken = paste-reset-token-here', '@kioskPin = paste-kiosk-pin-here', ''];
for (const route of routes) {
  const base = route.path === '/' ? '{{apiOrigin}}' : '{{apiUrl}}';
  const url = route.path === '/' ? '{{apiOrigin}}/' : `{{apiUrl}}${restPath(route)}`;
  const token = roleToken(route);
  httpLines.push(`### ${route.method} ${route.path}`);
  httpLines.push(`${route.method} ${url}`);
  if (token) httpLines.push(`Authorization: Bearer {{${token}}}`);
  if (!['GET', 'DELETE'].includes(route.method)) httpLines.push(`Content-Type: ${route.path.endsWith('/attachment') ? 'application/pdf' : 'application/json'}`);
  if (route.path.endsWith('/attachment') && route.method === 'PUT') httpLines.push('X-File-Name: TEST_attachment.pdf');
  const body = bodyFor(route);
  if (!['GET', 'DELETE'].includes(route.method) && body !== '—') httpLines.push('', body.startsWith('{') ? body : '%PDF-1.4 TEST attachment body');
  httpLines.push('', '');
}
fs.writeFileSync(path.join(outputDir, 'attendance.http'), `${httpLines.join('\n')}\n`);
process.stdout.write(`Generated route inventory and ${routes.length} HTTP/Postman requests.\n`);
