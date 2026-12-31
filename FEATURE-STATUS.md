# Feature Status — Clean Rebuild, Round 0

Audit date: 2026-12-25

## Audit notes

This is a source and database-schema audit of the current `backend/` and `frontend/` repositories. No application code or SQL was changed in Round 0. `Working` means a route and UI implementation are present by code inspection; it does not mean end-to-end behavior was proven in a browser. There is no browser-control tool available in this session.

The current backend connects directly to PostgreSQL with `pg` and uses custom JWT authentication. The repository has no Supabase client/configuration, and the local database reports no RLS. The target Supabase project cannot be inspected from this workspace because its URL and keys are not configured here. No secret values are included in this report.

## Feature matrix

| # | Feature | Status | Evidence |
|---:|---|---|---|
| 1 | Login, logout, forgot/reset password, token expiry, role redirect | Stub | Login/logout and bearer JWT are implemented (`src/routes/authRoutes.js`, `src/services/authService.js`, `frontend/js/core/auth.js`); forgot/reset controllers return HTTP 503 (`src/controllers/authController.js:21,25`). |
| 2 | Users create/edit/disable and CSV import | Working | Admin-only CRUD and import routes are mounted (`src/routes/userRoutes.js`); `frontend/js/pages/users.js` wires forms and CSV results. Browser writes were not checked. |
| 3 | Profile info, avatar, change password | Missing | `frontend/js/pages/profile.js:31` cancels submit; only `/auth/me` is available. No profile update, avatar, or password-change route was found. |
| 4 | Classes CRUD, schedule, teacher | Working | `/api/classes` routes and class service implement create/update/archive and schedule/teacher fields (`src/routes/classRoutes.js`, `src/services/classService.js`); `frontend/js/pages/classes.js` has matching forms. |
| 5 | Enrollment add/remove, bulk, CSV | Working | Enrollment routes and class service support roster changes/import (`src/routes/enrollmentRoutes.js`, `src/services/classService.js`); class page includes selection and CSV handlers. |
| 6 | Students list, search, filters, details drawer, rate ring | Working | `/api/students` and `frontend/js/pages/students.js` provide list, filters, pagination, details, and class/account actions. Rate totals still need the shared formula fix. |
| 7 | Sessions create/start/edit/close/countdown | Working | Session routes/service and take-attendance page provide session lifecycle and timers (`src/routes/sessionRoutes.js`, `src/services/sessionService.js`, `frontend/js/pages/take-attendance.js`). |
| 8 | Manual attendance P/T/U/E with note and mark all present | Broken | UI/API accept P/T/U/E and title-case values, but `database/schema.sql:96` stores `Present`, `Absent`, `Late`, `Excused`; reports use inconsistent denominators. |
| 9 | Check-in by the new letters+numbers code | Missing | Current generator is an eight-digit numeric code with a one-minute expiry (`src/services/sessionService.js:220-230`). It has no requested alphabet, length setting, normalized code column, enrolled-session lookup, or new-code format constraint. |
| 10 | Rotating QR (signed token, 30 s slots) and student QR ID card scan | Broken | Session QR is signed but expires after 60 seconds (`src/services/sessionService.js:233-245`); student QR tokens are 30 seconds (`:364-369`). No stable/printable student QR ID-card flow was found. |
| 11 | Geofence with Haversine and clear distance error | Working | Server-side check-in uses configured coordinates and distance validation (`src/services/sessionService.js`); settings expose enable/location/radius. |
| 12 | Face registration with consent and delete-my-face-data | Working | Registration validates explicit consent and 128-value descriptors; self-delete route/service exists (`src/routes/faceRoutes.js`, `src/services/faceService.js`). Descriptors are not returned by these operations. |
| 13 | Face check-in, self 1:1 and class 1:N, Present/Late | Broken | Self and kiosk candidate paths, one-use liveness challenge, and Euclidean matching exist (`src/services/faceService.js`); there is no second-best ambiguity margin. |
| 14 | Kiosk mode | Broken | Kiosk page and camera loop exist, but exit-PIN verification returns 503 when `KIOSK_EXIT_PIN_HASH` is unset (`src/services/faceService.js`); kiosk behavior has no integrated smoke test. |
| 15 | Close session creates Absent/Excused without duplicates | Working | Session close inserts missing attendance and uses approved leave to choose Excused; a unique session/student index prevents duplicates (`src/services/sessionService.js`, `database/schema.sql`). Holiday exclusion is tracked in feature 25. |
| 16 | Edit attendance with required reason and audit log | Broken | Session-backed records require a reason and write an audit event (`src/services/sessionService.js`); non-session attendance edits do not require a reason. |
| 17 | Leave requests with upload, approve/reject, absent-to-excused | Broken | Create/review/upload routes exist. Attachments are stored in PostgreSQL `BYTEA` (`src/services/leaveService.js`), not private Supabase Storage; Supabase storage/RLS is absent. |
| 18 | Notifications, low-rate and consecutive-absence alerts | Broken | Notification list/read exists. Current notification inserts are for leave events; no low-rate or consecutive-absence alert job/generator was found. |
| 19 | Staff dashboard cards and charts | Broken | Admin dashboard endpoint is admin-only. `frontend/js/pages/teacher-dashboard.js` only runs a role guard and sets the title; it does not load or render dashboard data. |
| 20 | Student dashboard ring, heatmap, check-in button | Broken | The student page and API provide ring/heatmap/open-session data (`frontend/js/pages/student-dashboard.js`, `src/controllers/reportController.js`); API rate divides by all records, including Excused. |
| 21 | Student report and monthly class sheet (P/U/E/T grid) | Broken | Report queries divide present+late by all rows (`src/controllers/reportController.js:23-25,67-68`), while some frontend export calculations subtract Excused. Totals can disagree. |
| 22 | PDF, Excel, CSV, print | Working | Reports page has PDF/Excel/CSV and print paths (`frontend/js/pages/reports.js`, `src/controllers/reportController.js`). Export totals still depend on the report-rate fix. |
| 23 | Audit log with filters | Working | Admin audit routes, query service, filter and pagination UI exist (`src/routes/auditRoutes.js`, `src/services/auditQueryService.js`, `frontend/js/pages/audit-log.js`). |
| 24 | Settings: school, late minutes, thresholds, geofence, code length/expiry, time zone | Broken | School, late, threshold, and geofence settings persist (`src/services/settingsService.js`); code format/expiry settings and school time-zone behavior are absent. Email enablement returns 503 without a provider. |
| 25 | Holidays | Broken | Holiday CRUD/import exists (`src/services/settingsService.js`), but session close does not consult holidays before adding Absent/Excused records. |
| 26 | English/Khmer | Broken | Both locale files exist. Static JavaScript translation scan found `selectMonth` missing from both dictionaries. |
| 27 | Dark mode and responsive layout from 360 px | Working | Theme variables and responsive CSS exist (`frontend/css/variables.css`, `base.css`, page styles). Visual checks at 360 px were not performed. |
| 28 | PWA; never cache API calls with tokens | Working | Manifest and service worker exist; `frontend/sw.js` bypasses API and Authorization requests. Install/update behavior was not browser-tested. |
| 29 | Role-based sidebar and route guards | Broken | Admin/teacher/student guards exist, but frontend has `owner` pages/guards while database/API roles do not include `owner`. |
| 30 | Helmet, CORS, rate limits, validation, no leaked secrets | Broken | Helmet, exact local-origin CORS, bearer auth, and route validators exist. No general `express-rate-limit`, Supabase RLS, or Supabase service-role setup is present; CORS/API base are not LAN-configured. |

## Foundation findings

| Check | Finding |
|---|---|
| Backend data/auth provider | `src/config/database.js` creates a `pg.Pool`; auth is custom bcrypt/JWT. No `@supabase/supabase-js` dependency or Supabase URL/key configuration exists. |
| Existing database schema | `database/schema.sql` is one legacy schema file, not a numbered migration chain. Existing SQL values include title-case attendance statuses. `database/seed.sql` contains comments only. |
| RLS / storage | Local PostgreSQL is not using Supabase RLS; no bucket/policy setup exists. Leave files are in `BYTEA`; logo data is in settings. |
| Environment validation | `server.js` loads env and starts the service without a central `config/env.js` validation step. Required DB/JWT variables are not all checked with field-specific startup errors. |
| CORS/LAN | CORS defaults to `http://localhost:3000`; configured local origins were previously confirmed by preflight. There is no discovered LAN origin and the frontend server binds to `127.0.0.1`. |
| Frontend API URL | `frontend/js/config.js:2` hardcodes `http://127.0.0.1:5000/api`. |
| Package/scripts | Backend currently depends on `pg`, bcrypt and JWT; requested Supabase, rate-limit, multer, morgan, ESLint and Prettier setup is absent. Frontend has only a static-server `dev` script. |
| Tests | `npm test` passes 10 unit tests for helpers/CSV/validators. There is no end-to-end feature smoke suite. |
| Branch preservation | Backend branches found: `develop`, `main`, and their listed remotes. Frontend branches found: `main` and its listed remote. No `old-version` branch was visible in either repo. No branch was switched or created. |

## Round 0 completion

- Files added/updated in this round: `backend/docs/OLD-RULES.md` and this report only.
- Existing application/SQL files were not edited. No migration was run. The destructive reset script was not created or run in Round 0.
- The running API previously returned a connected health check, all 25 HTML files returned HTTP 200, and `npm test` passed 10/10. These checks do not establish interactive browser success.
- Manual click-through still required: sign in as each role; open each page in the sidebar; exercise one read and one write flow; inspect Console and Network; check code/QR expiry, leave review, exports, and camera release. Use disposable test records. Do not test a destructive reset.
- Round 1 depends on identifying the authoritative data source and providing a safe way to configure/inspect the Supabase project. No Supabase connection is configured in this workspace, while the only configured DB is local PostgreSQL.
- Planned target folder layout and additive migration sequence are included in `docs/OLD-RULES.md` and must be confirmed against the real Supabase schema before migration SQL is written.
