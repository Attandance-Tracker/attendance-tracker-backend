# Attendance Tracker Issue Report

Audit date: 2026-12-28  
Scope: local PostgreSQL, Express/JWT backend and static HTML/vanilla-JS frontend. No Supabase requirements are applied to this report.

## Issue inventory counts

| Severity | Count |
|---|---:|
| Critical | 0 |
| High | 13 |
| Medium | 16 |
| Low | 2 |
| **Total findings** | **31** |

| Current status | Count |
|---|---:|
| Fixed | 13 |
| Partly fixed | 1 |
| Open | 17 |

## Feature matrix

“Working” means the source path exists and the relevant API flow passed where one was tested. The browser portion could not be run in this session, so visual behavior and device-only flows are not certified.

| # | Feature | Status | Evidence |
|---:|---|---|---|
| 1 | Login, logout, forgot/reset, expiry, role redirect | Partly | Login/logout, refresh rotation, password change, expiry rejection and role checks pass. Forgot/reset return 503 until a mail delivery provider is configured (`src/controllers/authController.js:55-59`). |
| 2 | Users create/edit/disable and CSV import | Working | API tests passed create, update, disable, readback, import and duplicate rejection. |
| 3 | Profile info, avatar and password change | Working | `/auth/me` update, password change/token revocation, and private avatar upload/read/delete pass API tests; avatar bytes are validated and stay outside the public frontend folder. |
| 4 | Classes CRUD, schedule and teacher assignment | Working | Create, update, archive, roster and class ownership tests passed. |
| 5 | Enrollment add/remove, bulk and CSV | Working | Bulk add, duplicate-safe add, import and removal tests passed. |
| 6 | Students list, search, filters and detail | Working | Student create/search/read/update/delete and role-scope tests passed. Browser drawer and rate ring not visually verified. |
| 7 | Session create/start/edit/close/countdown | Working | Session lifecycle and repeat-close tests passed. Client countdown was inspected but not browser-tested. |
| 8 | Manual P/T/U/E, notes and mark all | Broken | P/T/U/E and notes flow passed, but database/API status values are title-case rather than the required canonical lowercase values (`database/schema.sql:96`). |
| 9 | Check-in by required letters+numbers code | Working | The server generates six ambiguity-safe characters with at least one letter and digit, displays `ABC-123`, normalizes lowercase/dashes, supports code-only enrolled-session lookup, and locks after five wrong tries. API tests pass. |
| 10 | Rotating QR and student QR card | Broken | QR check-in works, but session QR lasts 60 seconds rather than 30 (`src/services/sessionService.js:274`); no durable printable student ID-card workflow was found. |
| 11 | Geofence | Working | Inside/outside check-in tests passed. Browser geolocation/device behavior was not tested. |
| 12 | Face registration consent and deletion | Working | Consent, descriptor validation, deletion and descriptor non-disclosure tests passed. |
| 13 | Face self/class check-in | Broken | Self-mode check-in passed; matching lacks the required second-best ambiguity margin (`src/services/faceService.js:100-113`), and class/kiosk mode was not end-to-end tested. |
| 14 | Kiosk mode | Broken | Kiosk PIN endpoint returns 503 when `KIOSK_EXIT_PIN_HASH` is not configured (`src/services/faceService.js:125`). Browser camera/fullscreen behavior was not verified. |
| 15 | Close session to Absent/Excused, no duplicates | Working | Close-session tests verified absent/excused and repeat-close behavior. Holiday exclusion remains broken under feature 25. |
| 16 | Attendance edit reason and audit | Broken | Session-backed edit reason/audit flow passed; non-session attendance edits do not require a reason (`src/services/sessionService.js:401-416`). |
| 17 | Leave request, upload, approve/reject | Working | Create/review, authenticated attachment upload and readback pass in the `files` and `leave` API tests. Attachment bytes remain in PostgreSQL; see M-11. |
| 18 | Notifications and low-rate/absence alerts | Broken | Per-user notification read/list flows exist; no low-rate or consecutive-absence alert generator was found. |
| 19 | Staff dashboard cards/charts | Partly | Teacher dashboard cards now load real class-scoped counts from `/api/dashboard` with loading, empty, error and retry states. The static dashboard has no chart; interactive browser rendering was not verified. |
| 20 | Student dashboard ring/heatmap/check-in | Working | Student dashboard endpoints return real scoped data; rate calculations now exclude Excused from the denominator. API tests pass. |
| 21 | Student report and monthly class sheet | Working | Student report rates use the corrected denominator, and `/api/reports/monthly-sheet` returns a class-scoped P/T/U/E grid with holidays. API tests pass. |
| 22 | PDF/Excel/CSV/print | Broken | Frontend export paths exist, but report totals inherit the wrong rate formula; backend exposes CSV only (`GET /api/reports/export`). Browser export/print was not verified. |
| 23 | Audit log filters | Working | Admin list/filter/pagination and non-admin rejection tests passed. |
| 24 | Settings including school, late, geofence, code and timezone | Broken | Existing settings and geofence work; code length/expiry and school timezone settings are absent. |
| 25 | Holidays | Broken | Holiday CRUD/import passed, but session close does not consult holidays before inserting absence records (`src/services/sessionService.js:164-173`). |
| 26 | English/Khmer | Broken | `reports.js` uses `selectMonth`, but the key is absent from both locale dictionaries. |
| 27 | Dark mode and responsive layout | Working | Theme and responsive styles are present. Dark contrast and 360 px behavior were not browser-tested. |
| 28 | PWA without caching authenticated API calls | Working | `frontend/sw.js:15-20` bypasses Authorization and `/api` requests. Install/update behavior was not browser-tested. |
| 29 | Role-based sidebar and route guards | Broken | Frontend guards include `owner` (`frontend/js/pages/users.js:414`, `classes.js:620`); backend/database roles are admin, teacher and student. |
| 30 | Security: CORS, rate limit, validation and secrets | Partly | Exact CORS, Helmet, pinned HS256 validation, validators and login/check-in rate limits pass API checks. LAN access still requires adding the exact frontend LAN origin to `CORS_ORIGINS`. |

## Highest priority outstanding work

1. **H-06 Password recovery still needs mail delivery.** Forgot/reset remain an explicit 503 because no delivery provider is configured; reset tokens are not leaked in responses or logs.
2. **H-09 LAN access needs an exact origin.** The frontend now binds for LAN and derives the API hostname, but the local `.env` must list the precise origin used on the LAN.
3. **M-01 Session QR lifetime is 60 seconds.** The requested rotation slot is 30 seconds.
4. **M-02 Face matching lacks an ambiguity margin.** A close second candidate is not rejected.
5. **M-03 Session close ignores holidays.** It can create Absent records on holiday dates.
6. **M-04 Low-rate/consecutive-absence alert generation is missing.**
7. **M-05 Code expiry/length and timezone are not configurable in settings.**
8. **M-07 Attendance reads are unbounded and some roster writes use N+1 queries.**
9. **M-08 Twelve foreign-key columns lack a leading index.**
10. **M-09 Startup does not validate all required environment variables before listening.**

## Issues

| ID | Severity | Area | Where | Evidence | Root cause | Suggested fix | Status |
|---|---|---|---|---|---|---|---|
| H-01 | High | Check-in code | `src/services/sessionService.js:260-300`; `tests/api/sessions.test.js` | Earlier generation returned numeric codes; the final test asserts six ambiguity-safe characters, one letter, one digit and grouped display. | Generator previously sampled only integers. | — | Fixed (`sessionService.js`; `tests/api/sessions.test.js`) |
| H-02 | High | Check-in code | `src/services/sessionService.js:366-385`; `tests/api/attendance.test.js` | Earlier lowercase/dashed submission returned 401. Final tests accept lowercase/dashes and code-only lookup for enrolled open sessions; lockout is five minutes after five wrong tries. | Submitted text was hashed without normalization and the lock timer was 15 minutes. | — | Fixed (`sessionService.js`; `tests/api/attendance.test.js`) |
| H-03 | High | Leave files | `src/controllers/leaveController.js:17`; `src/services/leaveService.js:70-81`; `tests/api/files.test.js` | Earlier valid PNG returned 400. Final upload returns 204, readback is authorized and stored bytes match. | Service validated the wrapper instead of its Buffer payload. | — | Fixed (`leaveService.js`; `tests/api/files.test.js`) |
| H-04 | High | Authentication security | `src/middleware/rateLimiter.js`; `src/routes/authRoutes.js:13`; `tests/api/security.test.js` | Final repeated bad logins return 429; code check-in also rate limits per IP/account/session, in addition to the database lock. | The login route previously had no limiter. | — | Fixed (`rateLimiter.js`; `tests/api/security.test.js`) |
| H-05 | High | API contract | `src/middleware/responseEnvelope.js`; `tests/api/consistency.test.js` | Final success JSON has `{ success: true, data }`; errors have `{ success: false, error: { code, message } }`. The report export remains `text/csv`. | Controllers sent route-specific JSON shapes. | — | Fixed (`responseEnvelope.js`; `tests/api/consistency.test.js`) |
| H-06 | High | Auth recovery | `src/controllers/authController.js:55-59`; `tests/api/auth.test.js` | Forgot/reset still return 503 with a clear provider-not-configured message. | No email delivery provider or SMTP configuration exists; a secure reset link cannot reach the account owner. | Configure an email delivery provider and implement hashed, expiring, one-use reset tokens with tests. | Open (blocked on delivery configuration) |
| H-07 | High | Profile | `frontend/js/pages/profile.js`; `src/routes/authRoutes.js:16-26`; `src/services/authService.js:120-205`; migration `database/migrations/002_profile_avatar.sql` | Profile updates and password change persist; password change invalidates old JWTs; avatar upload/read/delete pass API assertions. Private image files are signature/size checked. | The page and API had no current-account mutation routes. | — | Fixed (`authService.js`, profile page, migration `002_profile_avatar.sql`, auth API tests) |
| H-08 | High | Teacher dashboard | `frontend/js/pages/teacher-dashboard.js`; `src/controllers/dashboardController.js`; `tests/api/dashboard.test.js` | Teacher API returns their class/student/session totals and the page renders them with loading/empty/error/retry states. | Dashboard route was admin-only and the teacher module was empty. | — | Fixed (`dashboardController.js`, teacher dashboard page, dashboard API test) |
| H-09 | High | Frontend connectivity | `frontend/js/config.js`; `frontend/package.json`; `backend/.env.example:16` | Frontend binds `0.0.0.0` and derives API host on port 5000. Exact loopback CORS origins remain; the user’s current LAN address is not available in the environment. | The API URL/server bind assumed loopback and CORS had no LAN origin. | Add the exact `http://<LAN-IP>:5500` origin to the local backend `.env` when opening the frontend from a phone/other LAN device. | Partly fixed (frontend config; LAN origin pending) |
| H-10 | High | Attendance reports | `src/controllers/reportController.js`; `tests/api/reports.test.js`; `tests/api/dashboard.test.js` | A fixture with one Present and one Excused record reports 100%; student dashboard and monthly rows use the same denominator rule. | Queries counted Excused in the denominator. | — | Fixed (`reportController.js`; report/dashboard tests) |
| H-11 | High | Auth lifecycle | `src/services/authService.js`; `src/middleware/authMiddleware.js`; migration `database/migrations/001_auth_token_version.sql`; `frontend/js/core/api.js` | Rotation returns new tokens and rejects reuse. Password change revokes existing access and refresh tokens; frontend retries one unauthorized request after refresh. | Refresh-token storage/rotation and token-version revocation were absent. | — | Fixed (`authService.js`, `authMiddleware.js`, API client, migration `001_auth_token_version.sql`, auth tests) |
| H-12 | High | Monthly report | `src/routes/reportRoutes.js`; `src/controllers/reportController.js`; `frontend/js/pages/reports.js`; `tests/api/reports.test.js` | New validated route returns class-scoped monthly status cells, dates, holiday flags and totals; report UI selects a class and loads it. | The backend had no monthly class-sheet contract; UI synthesized fake/partial records from unscoped lists. | — | Fixed (`reportRoutes.js`, `reportController.js`, reports page, API test) |
| H-13 | High | SPA lifecycle | `frontend/js/core/page.js`; camera/timer page modules | SPA navigation dispatches cleanup before replacing content; check-in, kiosk, face, camera-test, notifications and take-attendance stop streams/timers. | Cleanup listened only for full-document `pagehide`. | — | Fixed (`page.js` and page cleanup handlers) |
| M-01 | Medium | QR expiry | `src/services/sessionService.js:233-245` | Session QR token is signed for 60 seconds, while the requested slot is 30 seconds. | Token expiry is hardcoded to 60 seconds. | Use 30-second slots and test expiration, rotation and tampering. | Open |
| M-02 | Medium | Face matching | `src/services/faceService.js:100-113` | Code selects the closest candidate and compares only against the configured threshold. | No second-best margin check separates ambiguous matches when multiple students have face data. | Compare best and second-best distances only when at least two candidates exist; test ambiguity and single-candidate matching. | Open |
| M-03 | Medium | Holidays | `src/services/sessionService.js:164-173`; `database/schema.sql:148-152` | Close-session insert chooses Absent/Excused from leave only and does not query `school_holidays`. | Holiday data is disconnected from absence generation. | Skip automatic absence records for configured holidays and include holidays in monthly reports. | Open |
| M-04 | Medium | Alerts | `src/services/notificationService.js`; `src/services/leaveService.js:40-48`; `src/services/sessionService.js` | Notification creation is tied to leave events; no low-rate or consecutive-absence job/generator was found. | Alert rules and scheduled evaluation are not implemented. | Add deduplicated alert generation for configured thresholds and a repeatable job test. | Open |
| M-05 | Medium | Settings | `src/services/settingsService.js:12-45`; `src/services/sessionService.js:225-230` | Settings persist school, late, threshold and geofence fields; no code-length, code-expiry or timezone fields exist. | Behavior settings are partly hardcoded in session logic and timestamps lack a school display timezone setting. | Add validated settings and consume them in code generation/expiry and timestamp formatting. | Open |
| M-06 | Medium | Role model | `frontend/js/pages/users.js:414`; `frontend/js/pages/classes.js:620`; backend role check in `database/schema.sql:20-26` | Frontend guards accept `owner`; backend schema allows only admin, teacher and student. | Frontend and backend define different role sets. | Remove the unsupported role or define it consistently in backend authorization, database constraints and frontend guards. | Open |
| M-07 | Medium | Attendance performance | `src/services/attendanceService.js:8-24`; `src/services/sessionService.js:391-402`; `src/services/classService.js:137-155` | Attendance list query has no limit/pagination. Manual attendance and enrollment perform queries inside item loops; manual marking also queries session start time per record. | Lists are unbounded and repeated DB calls grow with roster size. | Add bounded pagination and batch/transactional SQL for roster writes and session date lookup. | Open |
| M-08 | Medium | Database indexes | Part 0 PostgreSQL catalog review; `database/schema.sql` foreign-key definitions | Catalog inspection found 12 foreign-key columns without a leading supporting index. | Schema defines references but does not add an index for each queried FK path. | Add measured indexes in a new migration after confirming query plans; leave existing SQL files unchanged. | Open |
| M-09 | Medium | Startup configuration | `server.js:1-18`; `src/config/database.js:3-10`; `backend/.env.example` | Startup creates the pool from environment values and reaches a connection attempt without validating each required variable. | There is no central startup env validator with clear field-specific errors. | Validate DB host/name/user, password, JWT secret, port, CORS origins and upload configuration before opening the listener. | Open |
| M-10 | Medium | JWT verification | `src/middleware/authMiddleware.js:19-24`; `src/utils/generateToken.js:8-18`; `tests/api/security.test.js` | Signing pins HS256; verification accepts only HS256. A new API test signs an otherwise valid HS384 token and confirms a 401. | Signing and verification previously relied on library defaults rather than an explicit pinned algorithm. | — | Fixed (`authMiddleware.js`, `generateToken.js`, security API test) |
| M-11 | Medium | Attachment storage | `database/schema.sql` leave request columns; `src/services/leaveService.js:78-81` | Attachment bytes are written to PostgreSQL `attachment_data BYTEA`; no disk upload directory is configured in `.env.example`. | The implementation does not match the requested local-disk file storage and cannot apply file cleanup/retention separately from DB rows. | Store validated files under a configured private upload directory, keep opaque metadata in PostgreSQL, and authorize reads before streaming. | Open |
| M-12 | Medium | Localization | `frontend/js/pages/reports.js:276,462`; `frontend/locales/en.json`; `frontend/locales/km.json` | `selectMonth` is requested by the report page but is absent in both dictionaries. | The dictionary scan missed a key referenced in runtime code. | Add the key to both locales and test that dictionary lookups do not fall back to the raw key. | Open |
| M-13 | Medium | Status values | `database/schema.sql:96`; `src/services/sessionService.js:7-8`; `src/controllers/attendanceController.js:20` | DB values are `Present`, `Absent`, `Late`, `Excused`; UI/API also use P/T/U/E. | Status mapping is repeated and stored values differ from the requested canonical lowercase values. | Establish one canonical DB/API representation and centralize P/T/U/E presentation mapping. | Open |
| M-14 | Medium | Database migrations | `scripts/migrate.js:8-16`; `database/schema.sql`; Part 0 catalog review | Migration script replays one schema file; the database has no `schema_migrations` table or numbered migration history. | Schema changes have no applied-version record, making environment drift hard to detect. | Introduce new numbered, additive migrations and a migration ledger; do not edit already-run SQL. | Open |
| M-15 | Medium | Kiosk access | `src/services/faceService.js:123-151`; API test report | Kiosk PIN verification returns 503 when `KIOSK_EXIT_PIN_HASH` is unset; `.env.example` leaves it disabled by default. | No kiosk PIN is configured in the current environment. | Provide a secure setup path and startup status check for the PIN; preserve hashed storage and lockout behavior. | Open |
| M-16 | Medium | API test runner | `scripts/run-api-tests.js` | When port 5000 was already occupied, the child API failed to bind but the runner accepted the other server's `/health` response; tests then hit that server and produced cascading 500s. | Readiness checked only the URL, not that the spawned child had bound successfully. | Await the child server's listening message before probing health and fail if it exits before binding. | Fixed (`run-api-tests.js`; full suite passes with 62/62 tests) |
| L-01 | Low | Lint/format tooling | `backend/package.json:5-23`; `frontend/package.json:4-11` | No ESLint or Prettier configuration/scripts exist; prior static review could not run ESLint. | Development quality tools are not configured in either repo. | Add dev-only ESLint/Prettier configs and `lint`/`format` scripts; run them in CI. | Open |
| L-02 | Low | Node support declaration | `backend/package.json:14-16` | Backend declares Node `>=20`, while the requested built-in test environment is Node 18+. | The package engine range excludes otherwise supported Node 18 test environments. | Confirm the actual minimum runtime, then align `engines` and test CI; avoid claiming Node 18 compatibility until verified. | Open |

## Part 3 test summary

- Test database: `attendance_tracker_test`; all setup, API calls and cleanup were scoped to this database. Cleanup verified after the run.
- Results: 62 tests passed, 0 failed; 526 API calls measured, 0 over 1000 ms.
- Route inventory: 84 registered routes; missing-token and malformed-token probes passed for protected routes; constrained-role probes passed.
- `npm.cmd test` (which runs the isolated API runner) and `npm.cmd run test:routes` passed. JavaScript syntax checks passed across both repositories.
- `.env.test` defaults to port 5000. The final validation used a temporary port 5002 override because port 5000 was occupied by a running local API process.
- `npm audit` passed with 0 reported vulnerabilities in both repos during Part 1. Existing unit tests passed 10/10 during Part 1.

## Audit limitations

Part 2 interactive browser checks were not completed because no browser-control tool was available. The earlier static HTTP check returned 200 for all 25 frontend HTML pages, but this does not prove role-specific rendering, responsive layout, camera release, console cleanliness, or persisted browser actions. Do not interpret the source-presence “Working” statuses above as a completed visual browser pass.

## Fix status

High batch complete: 11 High issues are Fixed, H-09 is Partly fixed pending the exact LAN origin, and H-06 remains Open pending an email delivery provider. M-10 and M-16 are Fixed with API tests. Across all 31 findings: 13 Fixed, 1 Partly fixed, 17 Open. The next batch is Medium and begins after the user says **“Next batch.”**
