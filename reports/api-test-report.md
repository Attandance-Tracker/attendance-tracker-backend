# API Test Report

Database: `attendance_tracker_test`  
Generated: 2026-12-29T04:17:17.775Z

| AREA | TEST | PASS/FAIL/SKIP | STATUS | test ms |
|---|---|---:|---|---:|
| face | face: admin can load the student roster and filter it by student ID | PASS | ok | 1663 |
| face | face: requires consent, validates 1024 finite arrays, and hides enrolled embeddings | PASS | ok | 1223 |
| face | face: stores only a consented small display photo, serves it after a fresh read, and removes it independently | PASS | ok | 606 |
| face | face: exact and similar embeddings check in, repeats are idempotent, and unrelated input saves nothing | PASS | ok | 1761 |
| face | face: class with no Human enrollment returns NO_ENROLLED_FACES and saves no attendance | PASS | ok | 240 |
| face | face: teacher enrolls one class photo and kiosk check-in saves the matched student | PASS | ok | 286 |
| face | face: margin is ignored with one candidate and rejects an ambiguous two-candidate match | PASS | ok | 527 |
| face | face: late check-in uses the session/database time and rejects a student outside the class | PASS | ok | 487 |
| face | face: calibration returns same/different scores and never returns test embeddings | PASS | ok | 205 |
| face | face: manual confirm stores its method and audit event | PASS | ok | 254 |
| face | face: AES-256-GCM round-trip preserves embeddings without exposing the key | PASS | ok | 21 |

## Summary

- Total tests: 11
- Passed: 11
- Failed: 0
- API calls measured: 115
- API calls over 1000 ms: 1
- Routes with baseline auth/public probes: 91; untested routes: 0

## Slow API calls

| METHOD | PATH | STATUS | ms |
|---|---|---:|---:|
| POST | /auth/login | 200 | 1323 |

## Raw TAP output

```text
TAP version 13
# Subtest: face: admin can load the student roster and filter it by student ID
ok 1 - face: admin can load the student roster and filter it by student ID
  ---
  duration_ms: 1663.2905
  type: 'test'
  ...
# Subtest: face: requires consent, validates 1024 finite arrays, and hides enrolled embeddings
ok 2 - face: requires consent, validates 1024 finite arrays, and hides enrolled embeddings
  ---
  duration_ms: 1222.9187
  type: 'test'
  ...
# Subtest: face: stores only a consented small display photo, serves it after a fresh read, and removes it independently
ok 3 - face: stores only a consented small display photo, serves it after a fresh read, and removes it independently
  ---
  duration_ms: 606.1609
  type: 'test'
  ...
# Subtest: face: exact and similar embeddings check in, repeats are idempotent, and unrelated input saves nothing
ok 4 - face: exact and similar embeddings check in, repeats are idempotent, and unrelated input saves nothing
  ---
  duration_ms: 1760.8054
  type: 'test'
  ...
# Subtest: face: class with no Human enrollment returns NO_ENROLLED_FACES and saves no attendance
ok 5 - face: class with no Human enrollment returns NO_ENROLLED_FACES and saves no attendance
  ---
  duration_ms: 239.6626
  type: 'test'
  ...
# Subtest: face: teacher enrolls one class photo and kiosk check-in saves the matched student
ok 6 - face: teacher enrolls one class photo and kiosk check-in saves the matched student
  ---
  duration_ms: 285.5545
  type: 'test'
  ...
# Subtest: face: margin is ignored with one candidate and rejects an ambiguous two-candidate match
ok 7 - face: margin is ignored with one candidate and rejects an ambiguous two-candidate match
  ---
  duration_ms: 526.6223
  type: 'test'
  ...
# Subtest: face: late check-in uses the session/database time and rejects a student outside the class
ok 8 - face: late check-in uses the session/database time and rejects a student outside the class
  ---
  duration_ms: 486.8538
  type: 'test'
  ...
# Subtest: face: calibration returns same/different scores and never returns test embeddings
ok 9 - face: calibration returns same/different scores and never returns test embeddings
  ---
  duration_ms: 205.1815
  type: 'test'
  ...
# Subtest: face: manual confirm stores its method and audit event
ok 10 - face: manual confirm stores its method and audit event
  ---
  duration_ms: 253.5429
  type: 'test'
  ...
# Subtest: face: AES-256-GCM round-trip preserves embeddings without exposing the key
ok 11 - face: AES-256-GCM round-trip preserves embeddings without exposing the key
  ---
  duration_ms: 20.7678
  type: 'test'
  ...
1..11
# tests 11
# suites 0
# pass 11
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 7922.2388

```
