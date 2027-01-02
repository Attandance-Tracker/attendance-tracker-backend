# Registered API Route Inventory

Generated from the Express router stack. “Implemented route” means a controller is mounted; it does not certify the feature works. Role restrictions and response notes are inferred from the mounted route/controller code.

| METHOD | PATH | WHO CAN CALL | IMPLEMENTED OR STUB | BODY / QUERY | RESPONSE |
|---|---|---|---|---|---|
| GET | `/` | Public | Implemented route | — | HTML status page |
| GET | `/api/attendance` | Admin, teacher, student (records role-scoped) | Implemented route | student_id, session_id, from, to, status, page, limit | { attendance } |
| POST | `/api/attendance` | Admin | Implemented route | { "student_id": "{{studentId}}", "attendance_date": "2098-01-01", "status": "P" } | { attendance } |
| PUT | `/api/attendance/:id` | Admin, assigned teacher | Implemented route | { "status": "T", "reason": "TEST_correction" } | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/attendance/check-in/code` | Student | Implemented route | { "code": "K7M4PX" } | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/attendance/check-in/face` | Admin, teacher, student | Implemented route | { "session_id": "{{sessionId}}", "embedding": [1024 normalized finite numbers], "model": "human-faceres", "liveness": { "real": 0.99, "live": 0.99 }, "mode": "class" } | { student, status: "Present" | "Late", checked_in_at, score, alreadyCheckedIn } |
| POST | `/api/attendance/check-in/face/manual-confirm` | Admin, teacher | Implemented route | { "session_id": "{{sessionId}}", "student_id": "{{studentId}}" } | { student, status, checked_in_at, alreadyCheckedIn } |
| POST | `/api/attendance/check-in/qr` | Student | Implemented route | { "token": "{{qrToken}}" } | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/attendance/check-in/student-qr` | Admin, teacher | Implemented route | { "session_id": "{{sessionId}}", "token": "{{studentQrToken}}" } | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/attendance/history` | Admin, teacher, student (records role-scoped) | Implemented route | student_id, session_id, from, to, status, page, limit | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/attendance/manual` | Admin, teacher | Implemented route | { "session_id": "{{sessionId}}", "records": [{ "student_id": "{{studentId}}", "status": "P", "note": "TEST_manual" }] } | { records } |
| GET | `/api/attendance/student-qr` | Student | Implemented route | — | JSON response envelope: { success: true, data } or { success: false, error } |
| DELETE | `/api/audit-logs` | Admin | Implemented route | — | 204 No Content (expected) |
| GET | `/api/audit-logs` | Admin | Implemented route | page, limit, from, to | JSON response envelope: { success: true, data } or { success: false, error } |
| DELETE | `/api/audit-logs/:id` | Admin | Implemented route | — | 204 No Content (expected) |
| POST | `/api/auth/forgot-password` | Public | Stub (503) | { "email": "{{email}}" } | 503 stub: { error } |
| POST | `/api/auth/login` | Public | Implemented route | { "username": "{{username}}", "password": "{{password}}" } | { success: true, data: { token, refresh_token, user } } |
| POST | `/api/auth/logout` | Authenticated user | Implemented route | { "refresh_token": "{{refreshToken}}" } | 204 No Content (expected) |
| GET | `/api/auth/me` | Authenticated user | Implemented route | — | { success: true, data: { user } } |
| PATCH | `/api/auth/me` | Authenticated user | Implemented route | {} | { success: true, data: { user } } |
| DELETE | `/api/auth/me/avatar` | Authenticated user | Implemented route | — | 204 No Content (expected) |
| GET | `/api/auth/me/avatar` | Authenticated user | Implemented route | — | private image bytes; Authorization required |
| PUT | `/api/auth/me/avatar` | Authenticated user | Implemented route | (raw PNG/JPG/WebP image body, maximum 2 MB) | 204 No Content (PNG/JPG/WebP bytes, up to 2 MB) |
| PUT | `/api/auth/me/password` | Authenticated user | Implemented route | { "current_password": "{{password}}", "new_password": "TEST_new_password_1234" } | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/auth/refresh` | Public | Implemented route | { "refresh_token": "{{refreshToken}}" } | { success: true, data: { token, refresh_token, user } } |
| POST | `/api/auth/reset-password` | Public | Stub (503) | { "access_token": "{{resetToken}}", "new_password": "TEST_password_1234" } | 503 stub: { error } |
| GET | `/api/classes` | Admin, teacher (own classes), student (enrolled classes) | Implemented route | search, page, limit (plus role/status or class filters where supported) | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/classes` | Admin, assigned teacher | Implemented route | { "name": "TEST_Class", "subject": "TEST_Subject", "term": "TEST_Term", "teacher_id": "{{teacherId}}", "schedule": { "days": [] } } | JSON response envelope: { success: true, data } or { success: false, error } |
| DELETE | `/api/classes/:id` | Admin, assigned teacher | Implemented route | — | 204 No Content (expected) |
| GET | `/api/classes/:id` | Admin, teacher (own classes), student (enrolled classes) | Implemented route | — | JSON response envelope: { success: true, data } or { success: false, error } |
| PATCH | `/api/classes/:id` | Admin, assigned teacher | Implemented route | { "room": "TEST_Room" } | JSON response envelope: { success: true, data } or { success: false, error } |
| DELETE | `/api/classes/:id/permanent` | Admin, assigned teacher | Implemented route | — | 204 No Content (expected) |
| GET | `/api/classes/:id/students` | Admin, assigned teacher | Implemented route | — | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/dashboard` | Admin, teacher (own classes) | Implemented route | date | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/enrollments` | Admin, teacher (class ownership enforced) | Implemented route | — | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/enrollments` | Admin, teacher (class ownership enforced) | Implemented route | { "class_id": "{{classId}}", "student_ids": ["{{studentId}}"] } | JSON response envelope: { success: true, data } or { success: false, error } |
| DELETE | `/api/enrollments/:classId/:studentId` | Admin, teacher (class ownership enforced) | Implemented route | — | 204 No Content (expected) |
| POST | `/api/enrollments/import` | Admin, teacher (class ownership enforced) | Implemented route | { "class_id": "{{classId}}", "rows": [{ "student_code": "TEST_STUDENT_001" }] } | JSON response envelope: { success: true, data } or { success: false, error } |
| DELETE | `/api/face/:studentId` | Admin | Implemented route | — | 204 No Content (expected) |
| POST | `/api/face/calibrate` | Admin | Implemented route | { "class_id": "{{classId}}", "samples": [{ "student_id": "{{studentId}}", "embedding": [1024 normalized finite numbers] }, { "student_id": "{{studentId}}", "embedding": [1024 normalized finite numbers] }] } | { sample_count, scores, same_scores, different_scores, suggested_threshold, false_matches } |
| POST | `/api/face/challenges` | Admin, teacher, student | Implemented route | { "session_id": "{{sessionId}}" } | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/face/kiosk/verify-pin` | Admin, teacher | Implemented route | { "pin": "{{kioskPin}}" } | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/face/register` | Admin, teacher, student | Implemented route | { "consent": true, "student_id": "{{studentId}}", "model": "human-faceres", "samples": [{ "embedding": [1024 normalized finite numbers], "quality": {} }, { "embedding": [1024 normalized finite numbers], "quality": {} }, { "embedding": [1024 normalized finite numbers], "quality": {} }] } | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/face/roster` | Admin | Implemented route | search, class_id, is_active, face_status, page, limit | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/face/status` | Admin, teacher, student | Implemented route | student_id | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/face/summary` | Admin | Implemented route | — | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/health` | Public | Implemented route | — | { status, database } |
| GET | `/api/leave` | Admin, teacher (assigned class), student (own request) | Implemented route | page, limit (leave also status) | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/leave` | Student (own request) | Implemented route | { "class_id": "{{classId}}", "start_date": "2098-01-01", "end_date": "2098-01-01", "reason": "TEST_leave" } | JSON response envelope: { success: true, data } or { success: false, error } |
| DELETE | `/api/leave/:id` | Student (own request) | Implemented route | — | 204 No Content (expected) |
| PATCH | `/api/leave/:id/:decision` | Admin, assigned teacher | Implemented route | { "review_note": "TEST_review" } | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/leave/:id/attachment` | Admin, teacher (assigned class), student (own request) | Implemented route | — | binary attachment |
| PUT | `/api/leave/:id/attachment` | Student (own request) | Implemented route | (raw PDF/JPG/PNG body; X-File-Name header) | 204 No Content (expected) |
| GET | `/api/notifications` | Authenticated user (own notifications) | Implemented route | page, limit (leave also status) | JSON response envelope: { success: true, data } or { success: false, error } |
| DELETE | `/api/notifications/:id` | Authenticated user (own notifications) | Implemented route | — | 204 No Content (expected) |
| PATCH | `/api/notifications/:id/read` | Authenticated user (own notifications) | Implemented route | — | JSON response envelope: { success: true, data } or { success: false, error } |
| PATCH | `/api/notifications/read-all` | Authenticated user (own notifications) | Implemented route | — | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/reports` | Admin, teacher (own classes) | Implemented route | date or from, to | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/reports/export` | Admin, teacher (own classes) | Implemented route | date or from, to | text/csv attachment |
| GET | `/api/reports/monthly-sheet` | Admin, teacher (own classes) | Implemented route | class_id, month (YYYY-MM) | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/reports/student-dashboard` | Student | Implemented route | — | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/reports/student/:id` | Admin, teacher (own classes) | Implemented route | date or from, to | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/sessions` | Admin, teacher, student (enrolled classes) | Implemented route | status, class_id, page, limit | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/sessions` | Admin, assigned teacher | Implemented route | { "class_id": "{{classId}}", "start_time": "2098-01-01T09:00:00Z", "end_time": "2098-01-01T10:00:00Z", "methods_enabled": ["manual", "code", "qr", "face"] } | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/sessions/:id` | Admin, assigned teacher | Implemented route | — | JSON response envelope: { success: true, data } or { success: false, error } |
| PATCH | `/api/sessions/:id` | Admin, assigned teacher | Implemented route | { "late_after_minutes": 10 } | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/sessions/:id/close` | Admin, assigned teacher | Implemented route | {} | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/sessions/:id/end` | Admin, assigned teacher | Implemented route | {} | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/sessions/:id/generate-code` | Admin, assigned teacher | Implemented route | {} | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/sessions/:id/roster` | Admin, assigned teacher | Implemented route | — | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/sessions/:id/rotate-qr` | Admin, assigned teacher | Implemented route | {} | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/sessions/:id/start` | Admin, assigned teacher | Implemented route | {} | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/settings` | Admin | Implemented route | — | JSON response envelope: { success: true, data } or { success: false, error } |
| PUT | `/api/settings` | Admin | Implemented route | { "school_name": "TEST_School", "late_after_minutes_default": 10, "min_attendance_rate": 75, "face_match_threshold": 0.55, "consecutive_absence_alert": 3, "geofence_enabled": false, "email_notifications_enabled": false } | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/settings/holidays` | Admin | Implemented route | page, limit (leave also status) | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/settings/holidays` | Admin | Implemented route | { "date": "2098-01-01", "name": "TEST_Holiday" } | JSON response envelope: { success: true, data } or { success: false, error } |
| DELETE | `/api/settings/holidays/:date` | Admin | Implemented route | — | 204 No Content (expected) |
| PUT | `/api/settings/holidays/:date` | Admin | Implemented route | { "date": "2098-01-01", "name": "TEST_Holiday" } | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/settings/holidays/import` | Admin | Implemented route | { "rows": [{ "date": "2098-01-01", "name": "TEST_Holiday" }] } | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/students` | Admin, teacher, student (own detail enforced) | Implemented route | search, page, limit (plus role/status or class filters where supported) | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/students` | Admin | Implemented route | {} | JSON response envelope: { success: true, data } or { success: false, error } |
| DELETE | `/api/students/:id` | Admin | Implemented route | — | 204 No Content (expected) |
| GET | `/api/students/:id` | Admin, teacher, student (own detail enforced) | Implemented route | — | JSON response envelope: { success: true, data } or { success: false, error } |
| PUT | `/api/students/:id` | Admin | Implemented route | {} | JSON response envelope: { success: true, data } or { success: false, error } |
| DELETE | `/api/students/:id/photo` | Admin | Implemented route | — | 204 No Content (expected) |
| GET | `/api/students/:id/photo` | Admin, teacher, student (own detail enforced) | Implemented route | — | JSON response envelope: { success: true, data } or { success: false, error } |
| PUT | `/api/students/:id/photo` | Admin | Implemented route | {} | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/teachers` | Admin | Implemented route | search, page, limit | { items, total, page, limit, total_pages } |
| GET | `/api/teachers/:id` | Admin, teacher (own profile enforced) | Implemented route | — | { teacher } |
| GET | `/api/teachers/me` | Teacher (own profile) | Implemented route | — | { teacher } |
| GET | `/api/users` | Admin | Implemented route | search, page, limit (plus role/status or class filters where supported) | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/users` | Admin | Implemented route | { "full_name": "TEST_User", "email": "test-new@example.invalid", "password": "TEST_password_1234", "role": "teacher" } | JSON response envelope: { success: true, data } or { success: false, error } |
| DELETE | `/api/users/:id` | Admin | Implemented route | — | 204 No Content (expected) |
| GET | `/api/users/:id` | Admin | Implemented route | — | JSON response envelope: { success: true, data } or { success: false, error } |
| PATCH | `/api/users/:id` | Admin | Implemented route | { "is_active": false } | JSON response envelope: { success: true, data } or { success: false, error } |
| PUT | `/api/users/:id` | Admin | Implemented route | { "full_name": "TEST_User_Updated" } | JSON response envelope: { success: true, data } or { success: false, error } |
| GET | `/api/users/:id/avatar` | Admin | Implemented route | — | JSON response envelope: { success: true, data } or { success: false, error } |
| POST | `/api/users/import` | Admin | Implemented route | { "rows": [{ "full_name": "TEST_User", "email": "test-import@example.invalid", "password": "TEST_password_1234", "role": "teacher" }] } | JSON response envelope: { success: true, data } or { success: false, error } |
