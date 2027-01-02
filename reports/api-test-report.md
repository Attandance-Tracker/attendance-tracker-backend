# API Test Report

Database: `attendance_tracker_test`  
Generated: 2027-01-01T07:31:50.665Z

| AREA | TEST | PASS/FAIL/SKIP | STATUS | test ms |
|---|---|---:|---|---:|
| attendance | attendance: manual P/T/U/E marking and history readback | PASS | ok | 1440 |
| attendance | attendance: direct admin record creation can be read back | PASS | ok | 73 |
| attendance | attendance: lowercase dashed codes normalize | PASS | ok | 861 |
| attendance | attendance: ended sessions cannot generate unusable check-in codes | PASS | ok | 275 |
| attendance | attendance: five wrong code attempts lock check-in | PASS | ok | 190 |
| attendance | attendance: geofence accepts an inside location and rejects an outside location | PASS | ok | 271 |
| attendance | attendance: expired and regenerated codes are rejected | PASS | ok | 337 |
| attendance | attendance: student code check-in rejects invalid code; list is role-scoped | PASS | ok | 21 |
| attendance | attendance: session record edit without reason is rejected | PASS | ok | 98 |
| attendance | attendance: valid code check-in marks once and duplicate retry is idempotent | PASS | ok | 131 |
| attendance | attendance: student QR ID and rotating session QR both check in | PASS | ok | 187 |
| audit logs | audit logs: admin can filter and paginate; non-admin is rejected | PASS | ok | 1017 |
| auth | auth: seeded admin can log in | PASS | ok | 495 |
| auth | auth: seeded teacher can log in | PASS | ok | 450 |
| auth | auth: seeded student can log in | PASS | ok | 417 |
| auth | auth: wrong password and unknown user use the same rejection status | PASS | ok | 422 |
| auth | auth: expired bearer token is rejected | PASS | ok | 10 |
| auth | auth: /me returns the authenticated admin; logout revokes a separately issued token | PASS | ok | 470 |
| auth | auth: recovery endpoints report their current implementation status | PASS | ok | 14 |
| auth | auth: profile changes persist and password changes revoke all prior tokens | PASS | ok | 3949 |
| auth | auth: refresh rotates its token and rejects reuse of the prior token | PASS | ok | 434 |
| classes | classes: teacher can list only owned TEST_ classes | PASS | ok | 503 |
| classes | classes: create, update and archive a TEST_ class | PASS | ok | 444 |
| classes | classes: roster endpoint returns membership data | PASS | ok | 30 |
| consistency | consistency: API data endpoints use the documented success/data envelope | PASS | ok | 814 |
| dashboard | dashboard: admin returns real summary and rejects invalid date | PASS | ok | 513 |
| dashboard | dashboard: teacher receives class-scoped live counts | PASS | ok | 740 |
| enrollments | enrollments: list, duplicate-safe bulk add and CSV-style import | PASS | ok | 535 |
| enrollments | enrollments: add and remove a separate TEST_ student | PASS | ok | 58 |
| enrollments | enrollments: teacher cannot manage a class assigned to another teacher | PASS | ok | 457 |
| face | face: admin can load the student roster and filter it by student ID | PASS | ok | 525 |
| face | face: requires consent, validates 1024 finite arrays, and hides enrolled embeddings | FAIL | failed | 428 |
| face | face: stores only a consented small display photo, serves it after a fresh read, and removes it independently | PASS | ok | 343 |
| face | face: exact and similar embeddings check in, repeats are idempotent, and unrelated input saves nothing | FAIL | failed | 502 |
| face | face: class with no Human enrollment returns NO_ENROLLED_FACES and saves no attendance | PASS | ok | 85 |
| face | face: teacher enrolls one class photo and kiosk check-in saves the matched student | PASS | ok | 170 |
| face | face: margin is ignored with one candidate and rejects an ambiguous two-candidate match | PASS | ok | 243 |
| face | face: late check-in uses the session/database time and rejects a student outside the class | FAIL | failed | 270 |
| face | face: calibration returns same/different scores and never returns test embeddings | PASS | ok | 162 |
| face | face: manual confirm stores its method and audit event | PASS | ok | 184 |
| face | face: AES-256-GCM round-trip preserves embeddings without exposing the key | PASS | ok | 8 |
| files | files: leave attachment accepts allowed image and rejects unsupported content type | PASS | ok | 1210 |
| health | health: API and PostgreSQL are reachable | PASS | ok | 64 |
| health | health: root landing page responds with HTML | PASS | ok | 10 |
| holidays | holidays: create, list, update, import and delete TEST_ holiday | PASS | ok | 676 |
| leave | leave: student creates request; staff approves; student list reflects decision | PASS | ok | 1901 |
| notifications | notifications: list, mark read, read all and delete stay user-scoped | PASS | ok | 1243 |
| reports | reports: summary, student summary and CSV export are accessible to staff | PASS | ok | 1263 |
| reports | reports: student dashboard is visible to students; bad dates are rejected | PASS | ok | 928 |
| reports | reports: excused records are excluded from attendance-rate denominator | PASS | ok | 263 |
| reports | reports: monthly class sheet is class-scoped and includes real status grid | PASS | ok | 93 |
| reports | reports: monthly sheet validates month and denies a teacher another class | PASS | ok | 7 |
| security | security: every protected registered route rejects missing authentication | PASS | ok | 499 |
| security | security: every protected registered route rejects a malformed bearer token | PASS | ok | 455 |
| security | security: constrained routes reject a role that is not allowed | PASS | ok | 1750 |
| security | security: bad token is rejected; injection input does not return 500 or disclose internals | PASS | ok | 458 |
| security | security: JWT verification rejects a token signed with a non-HS256 algorithm | PASS | ok | 9 |
| security | security: CORS blocks an untrusted origin and Helmet headers are present | PASS | ok | 17 |
| security | security: 5 MB JSON body is rejected cleanly | PASS | ok | 44 |
| security | security: login rate limit activates after repeated wrong passwords | PASS | ok | 52 |
| sessions | sessions: list, create, start, code, QR, roster and close | PASS | ok | 1080 |
| sessions | sessions: generated code contains allowed letters and digits | PASS | ok | 84 |
| sessions | sessions: unknown and invalid IDs return not-found and validation errors | PASS | ok | 22 |
| settings | settings: admin can read and update settings with readback | PASS | ok | 633 |
| students | students: admin creates, searches, reads, edits and deletes a TEST_ student | PASS | ok | 819 |
| students | students: invalid IDs are rejected and a student cannot view another student | PASS | ok | 502 |
| users | users: admin lists and creates a TEST_ teacher, then disables the account | PASS | ok | 1100 |
| users | users: students cannot list users; duplicate email is rejected | PASS | ok | 1182 |
| users | users: CSV-style row import returns a row report | PASS | ok | 977 |

## Summary

- Total tests: 69
- Passed: 66
- Failed: 3
- API calls measured: 627
- API calls over 1000 ms: 0
- Routes with baseline auth/public probes: 92; untested routes: 0

## Raw TAP output

```text
TAP version 13
# Subtest: attendance: manual P/T/U/E marking and history readback
ok 1 - attendance: manual P/T/U/E marking and history readback
  ---
  duration_ms: 1440.3941
  type: 'test'
  ...
# Subtest: attendance: direct admin record creation can be read back
ok 2 - attendance: direct admin record creation can be read back
  ---
  duration_ms: 73.193
  type: 'test'
  ...
# Subtest: attendance: lowercase dashed codes normalize
ok 3 - attendance: lowercase dashed codes normalize
  ---
  duration_ms: 861.2551
  type: 'test'
  ...
# Subtest: attendance: ended sessions cannot generate unusable check-in codes
ok 4 - attendance: ended sessions cannot generate unusable check-in codes
  ---
  duration_ms: 274.9
  type: 'test'
  ...
# Subtest: attendance: five wrong code attempts lock check-in
ok 5 - attendance: five wrong code attempts lock check-in
  ---
  duration_ms: 190.3185
  type: 'test'
  ...
# Subtest: attendance: geofence accepts an inside location and rejects an outside location
ok 6 - attendance: geofence accepts an inside location and rejects an outside location
  ---
  duration_ms: 271.1869
  type: 'test'
  ...
# Subtest: attendance: expired and regenerated codes are rejected
ok 7 - attendance: expired and regenerated codes are rejected
  ---
  duration_ms: 336.8945
  type: 'test'
  ...
# Subtest: attendance: student code check-in rejects invalid code; list is role-scoped
ok 8 - attendance: student code check-in rejects invalid code; list is role-scoped
  ---
  duration_ms: 21.1196
  type: 'test'
  ...
# Subtest: attendance: session record edit without reason is rejected
ok 9 - attendance: session record edit without reason is rejected
  ---
  duration_ms: 98.0548
  type: 'test'
  ...
# Subtest: attendance: valid code check-in marks once and duplicate retry is idempotent
ok 10 - attendance: valid code check-in marks once and duplicate retry is idempotent
  ---
  duration_ms: 130.7683
  type: 'test'
  ...
# Subtest: attendance: student QR ID and rotating session QR both check in
ok 11 - attendance: student QR ID and rotating session QR both check in
  ---
  duration_ms: 186.911
  type: 'test'
  ...
# Subtest: audit logs: admin can filter and paginate; non-admin is rejected
ok 12 - audit logs: admin can filter and paginate; non-admin is rejected
  ---
  duration_ms: 1016.9552
  type: 'test'
  ...
# Subtest: auth: seeded admin can log in
ok 13 - auth: seeded admin can log in
  ---
  duration_ms: 494.7199
  type: 'test'
  ...
# Subtest: auth: seeded teacher can log in
ok 14 - auth: seeded teacher can log in
  ---
  duration_ms: 450.1072
  type: 'test'
  ...
# Subtest: auth: seeded student can log in
ok 15 - auth: seeded student can log in
  ---
  duration_ms: 417.1105
  type: 'test'
  ...
# Subtest: auth: wrong password and unknown user use the same rejection status
ok 16 - auth: wrong password and unknown user use the same rejection status
  ---
  duration_ms: 421.7199
  type: 'test'
  ...
# Subtest: auth: expired bearer token is rejected
ok 17 - auth: expired bearer token is rejected
  ---
  duration_ms: 10.1264
  type: 'test'
  ...
# Subtest: auth: /me returns the authenticated admin; logout revokes a separately issued token
ok 18 - auth: /me returns the authenticated admin; logout revokes a separately issued token
  ---
  duration_ms: 470.0675
  type: 'test'
  ...
# Subtest: auth: recovery endpoints report their current implementation status
ok 19 - auth: recovery endpoints report their current implementation status
  ---
  duration_ms: 14.3807
  type: 'test'
  ...
# Subtest: auth: profile changes persist and password changes revoke all prior tokens
ok 20 - auth: profile changes persist and password changes revoke all prior tokens
  ---
  duration_ms: 3949.3781
  type: 'test'
  ...
# Subtest: auth: refresh rotates its token and rejects reuse of the prior token
ok 21 - auth: refresh rotates its token and rejects reuse of the prior token
  ---
  duration_ms: 434.3315
  type: 'test'
  ...
# Subtest: classes: teacher can list only owned TEST_ classes
ok 22 - classes: teacher can list only owned TEST_ classes
  ---
  duration_ms: 503.4264
  type: 'test'
  ...
# Subtest: classes: create, update and archive a TEST_ class
ok 23 - classes: create, update and archive a TEST_ class
  ---
  duration_ms: 444.0518
  type: 'test'
  ...
# Subtest: classes: roster endpoint returns membership data
ok 24 - classes: roster endpoint returns membership data
  ---
  duration_ms: 29.755
  type: 'test'
  ...
# Subtest: consistency: API data endpoints use the documented success/data envelope
ok 25 - consistency: API data endpoints use the documented success/data envelope
  ---
  duration_ms: 813.7199
  type: 'test'
  ...
# Subtest: dashboard: admin returns real summary and rejects invalid date
ok 26 - dashboard: admin returns real summary and rejects invalid date
  ---
  duration_ms: 513.4195
  type: 'test'
  ...
# Subtest: dashboard: teacher receives class-scoped live counts
ok 27 - dashboard: teacher receives class-scoped live counts
  ---
  duration_ms: 740.4366
  type: 'test'
  ...
# Subtest: enrollments: list, duplicate-safe bulk add and CSV-style import
ok 28 - enrollments: list, duplicate-safe bulk add and CSV-style import
  ---
  duration_ms: 534.9834
  type: 'test'
  ...
# Subtest: enrollments: add and remove a separate TEST_ student
ok 29 - enrollments: add and remove a separate TEST_ student
  ---
  duration_ms: 57.8396
  type: 'test'
  ...
# Subtest: enrollments: teacher cannot manage a class assigned to another teacher
ok 30 - enrollments: teacher cannot manage a class assigned to another teacher
  ---
  duration_ms: 456.6159
  type: 'test'
  ...
# Subtest: face: admin can load the student roster and filter it by student ID
ok 31 - face: admin can load the student roster and filter it by student ID
  ---
  duration_ms: 525.3741
  type: 'test'
  ...
# Subtest: face: requires consent, validates 1024 finite arrays, and hides enrolled embeddings
not ok 32 - face: requires consent, validates 1024 finite arrays, and hides enrolled embeddings
  ---
  duration_ms: 427.8594
  type: 'test'
  location: 'C:\\Users\\MSI\\Desktop\\Project_JS_DevOps\\backend\\tests\\api\\face.test.js:94:1'
  failureType: 'testCodeFailure'
  error: |-
    Expected values to be strictly equal:
    
    403 !== 400
    
  code: 'ERR_ASSERTION'
  name: 'AssertionError'
  expected: 400
  actual: 403
  operator: 'strictEqual'
  stack: |-
    TestContext.<anonymous> (C:\Users\MSI\Desktop\Project_JS_DevOps\backend\tests\api\face.test.js:102:10)
    process.processTicksAndRejections (node:internal/process/task_queues:104:5)
    async Test.run (node:internal/test_runner/test:1404:7)
    async Test.processPendingSubtests (node:internal/test_runner/test:969:7)
  ...
# Subtest: face: stores only a consented small display photo, serves it after a fresh read, and removes it independently
ok 33 - face: stores only a consented small display photo, serves it after a fresh read, and removes it independently
  ---
  duration_ms: 343.01
  type: 'test'
  ...
# Subtest: face: exact and similar embeddings check in, repeats are idempotent, and unrelated input saves nothing
not ok 34 - face: exact and similar embeddings check in, repeats are idempotent, and unrelated input saves nothing
  ---
  duration_ms: 502.2148
  type: 'test'
  location: 'C:\\Users\\MSI\\Desktop\\Project_JS_DevOps\\backend\\tests\\api\\face.test.js:186:1'
  failureType: 'testCodeFailure'
  error: |-
    {"success":false,"error":{"code":"FORBIDDEN","message":"You do not have permission to perform this action"}}
    
    403 !== 200
    
  code: 'ERR_ASSERTION'
  name: 'AssertionError'
  expected: 200
  actual: 403
  operator: 'strictEqual'
  stack: |-
    TestContext.<anonymous> (C:\Users\MSI\Desktop\Project_JS_DevOps\backend\tests\api\face.test.js:204:12)
    process.processTicksAndRejections (node:internal/process/task_queues:104:5)
    async Test.run (node:internal/test_runner/test:1404:7)
    async Test.processPendingSubtests (node:internal/test_runner/test:969:7)
  ...
# Subtest: face: class with no Human enrollment returns NO_ENROLLED_FACES and saves no attendance
ok 35 - face: class with no Human enrollment returns NO_ENROLLED_FACES and saves no attendance
  ---
  duration_ms: 84.7948
  type: 'test'
  ...
# Subtest: face: teacher enrolls one class photo and kiosk check-in saves the matched student
ok 36 - face: teacher enrolls one class photo and kiosk check-in saves the matched student
  ---
  duration_ms: 169.9948
  type: 'test'
  ...
# Subtest: face: margin is ignored with one candidate and rejects an ambiguous two-candidate match
ok 37 - face: margin is ignored with one candidate and rejects an ambiguous two-candidate match
  ---
  duration_ms: 243.4635
  type: 'test'
  ...
# Subtest: face: late check-in uses the session/database time and rejects a student outside the class
not ok 38 - face: late check-in uses the session/database time and rejects a student outside the class
  ---
  duration_ms: 269.7027
  type: 'test'
  location: 'C:\\Users\\MSI\\Desktop\\Project_JS_DevOps\\backend\\tests\\api\\face.test.js:356:1'
  failureType: 'testCodeFailure'
  error: |-
    Expected values to be strictly equal:
    + actual - expected
    
    + 'FORBIDDEN'
    - 'STUDENT_NOT_ENROLLED'
    
  code: 'ERR_ASSERTION'
  name: 'AssertionError'
  expected: 'STUDENT_NOT_ENROLLED'
  actual: 'FORBIDDEN'
  operator: 'strictEqual'
  stack: |-
    TestContext.<anonymous> (C:\Users\MSI\Desktop\Project_JS_DevOps\backend\tests\api\face.test.js:383:12)
    process.processTicksAndRejections (node:internal/process/task_queues:104:5)
    async Test.run (node:internal/test_runner/test:1404:7)
    async Test.processPendingSubtests (node:internal/test_runner/test:969:7)
  ...
# Subtest: face: calibration returns same/different scores and never returns test embeddings
ok 39 - face: calibration returns same/different scores and never returns test embeddings
  ---
  duration_ms: 161.5643
  type: 'test'
  ...
# Subtest: face: manual confirm stores its method and audit event
ok 40 - face: manual confirm stores its method and audit event
  ---
  duration_ms: 183.63
  type: 'test'
  ...
# Subtest: face: AES-256-GCM round-trip preserves embeddings without exposing the key
ok 41 - face: AES-256-GCM round-trip preserves embeddings without exposing the key
  ---
  duration_ms: 8.4142
  type: 'test'
  ...
# Subtest: files: leave attachment accepts allowed image and rejects unsupported content type
ok 42 - files: leave attachment accepts allowed image and rejects unsupported content type
  ---
  duration_ms: 1209.9798
  type: 'test'
  ...
# Subtest: health: API and PostgreSQL are reachable
ok 43 - health: API and PostgreSQL are reachable
  ---
  duration_ms: 64.3567
  type: 'test'
  ...
# Subtest: health: root landing page responds with HTML
ok 44 - health: root landing page responds with HTML
  ---
  duration_ms: 9.5853
  type: 'test'
  ...
# Subtest: holidays: create, list, update, import and delete TEST_ holiday
ok 45 - holidays: create, list, update, import and delete TEST_ holiday
  ---
  duration_ms: 675.5413
  type: 'test'
  ...
# Subtest: leave: student creates request; staff approves; student list reflects decision
ok 46 - leave: student creates request; staff approves; student list reflects decision
  ---
  duration_ms: 1901.3274
  type: 'test'
  ...
# Subtest: notifications: list, mark read, read all and delete stay user-scoped
ok 47 - notifications: list, mark read, read all and delete stay user-scoped
  ---
  duration_ms: 1242.5884
  type: 'test'
  ...
# Subtest: reports: summary, student summary and CSV export are accessible to staff
ok 48 - reports: summary, student summary and CSV export are accessible to staff
  ---
  duration_ms: 1262.8067
  type: 'test'
  ...
# Subtest: reports: student dashboard is visible to students; bad dates are rejected
ok 49 - reports: student dashboard is visible to students; bad dates are rejected
  ---
  duration_ms: 927.8498
  type: 'test'
  ...
# Subtest: reports: excused records are excluded from attendance-rate denominator
ok 50 - reports: excused records are excluded from attendance-rate denominator
  ---
  duration_ms: 262.9564
  type: 'test'
  ...
# Subtest: reports: monthly class sheet is class-scoped and includes real status grid
ok 51 - reports: monthly class sheet is class-scoped and includes real status grid
  ---
  duration_ms: 92.9484
  type: 'test'
  ...
# Subtest: reports: monthly sheet validates month and denies a teacher another class
ok 52 - reports: monthly sheet validates month and denies a teacher another class
  ---
  duration_ms: 6.7721
  type: 'test'
  ...
# Subtest: security: every protected registered route rejects missing authentication
ok 53 - security: every protected registered route rejects missing authentication
  ---
  duration_ms: 498.538
  type: 'test'
  ...
# Subtest: security: every protected registered route rejects a malformed bearer token
ok 54 - security: every protected registered route rejects a malformed bearer token
  ---
  duration_ms: 455.4206
  type: 'test'
  ...
# Subtest: security: constrained routes reject a role that is not allowed
ok 55 - security: constrained routes reject a role that is not allowed
  ---
  duration_ms: 1750.007
  type: 'test'
  ...
# Subtest: security: bad token is rejected; injection input does not return 500 or disclose internals
ok 56 - security: bad token is rejected; injection input does not return 500 or disclose internals
  ---
  duration_ms: 458.1007
  type: 'test'
  ...
# Subtest: security: JWT verification rejects a token signed with a non-HS256 algorithm
ok 57 - security: JWT verification rejects a token signed with a non-HS256 algorithm
  ---
  duration_ms: 8.6277
  type: 'test'
  ...
# Subtest: security: CORS blocks an untrusted origin and Helmet headers are present
ok 58 - security: CORS blocks an untrusted origin and Helmet headers are present
  ---
  duration_ms: 17.3973
  type: 'test'
  ...
# Subtest: security: 5 MB JSON body is rejected cleanly
ok 59 - security: 5 MB JSON body is rejected cleanly
  ---
  duration_ms: 43.5246
  type: 'test'
  ...
# Subtest: security: login rate limit activates after repeated wrong passwords
ok 60 - security: login rate limit activates after repeated wrong passwords
  ---
  duration_ms: 51.6457
  type: 'test'
  ...
# Subtest: sessions: list, create, start, code, QR, roster and close
ok 61 - sessions: list, create, start, code, QR, roster and close
  ---
  duration_ms: 1080.4327
  type: 'test'
  ...
# Subtest: sessions: generated code contains allowed letters and digits
ok 62 - sessions: generated code contains allowed letters and digits
  ---
  duration_ms: 84.3723
  type: 'test'
  ...
# Subtest: sessions: unknown and invalid IDs return not-found and validation errors
ok 63 - sessions: unknown and invalid IDs return not-found and validation errors
  ---
  duration_ms: 21.7956
  type: 'test'
  ...
# Subtest: settings: admin can read and update settings with readback
ok 64 - settings: admin can read and update settings with readback
  ---
  duration_ms: 632.9111
  type: 'test'
  ...
# Subtest: students: admin creates, searches, reads, edits and deletes a TEST_ student
ok 65 - students: admin creates, searches, reads, edits and deletes a TEST_ student
  ---
  duration_ms: 818.8337
  type: 'test'
  ...
# Subtest: students: invalid IDs are rejected and a student cannot view another student
ok 66 - students: invalid IDs are rejected and a student cannot view another student
  ---
  duration_ms: 502.4731
  type: 'test'
  ...
# Subtest: users: admin lists and creates a TEST_ teacher, then disables the account
ok 67 - users: admin lists and creates a TEST_ teacher, then disables the account
  ---
  duration_ms: 1099.6319
  type: 'test'
  ...
# Subtest: users: students cannot list users; duplicate email is rejected
ok 68 - users: students cannot list users; duplicate email is rejected
  ---
  duration_ms: 1182.4119
  type: 'test'
  ...
# Subtest: users: CSV-style row import returns a row report
ok 69 - users: CSV-style row import returns a row report
  ---
  duration_ms: 977.0251
  type: 'test'
  ...
1..69
# tests 69
# suites 0
# pass 66
# fail 3
# cancelled 0
# skipped 0
# todo 0
# duration_ms 40250.4012

```
