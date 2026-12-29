# Old System Rules and Round 0 Findings

Date: 2026-12-25

This document records the current behavior found in the existing backend and frontend before any rebuild. Round 0 changed documentation only. The existing application code and SQL were left in place.

## Business rules worth keeping

These rules are already represented in the old code and should carry forward unless the school owner changes them:

1. **Roles and access:** `admin`, `teacher`, and `student` are the real backend roles. Admins manage school-wide data; teachers are scoped to classes they teach; students act on their own student account and attendance.
2. **Class enrollment:** students must be enrolled in a class to check in to that class. Class/student enrollment is unique, and class schedule and teacher assignment are first-class data.
3. **Session lifecycle:** sessions move through `scheduled`, `open`, and `closed`; a session has UTC start/end timestamps; an open session is unique per class. Attendance cannot be checked into a closed or ended session.
4. **Attendance timing:** the class/session `late_after_minutes` setting distinguishes Present from Late. Duplicate session attendance is blocked by a database uniqueness constraint.
5. **Attendance method and reason:** attendance can be recorded manually, by code, QR, or face. Session-backed edits require a reason and write an audit record.
6. **Leave decisions:** a student can submit a date-bounded leave request; staff review it. Approved leave is the reason a missing student receives Excused when a session closes.
7. **Face-data privacy:** registration requires explicit consent; descriptor arrays are validated as 128 finite values; students can delete their stored face data. Liveness challenges are one-use and expire.
8. **Geofence:** when enabled, the server checks the student's coordinates against the configured school location/radius.
9. **Audit trail:** sensitive operations such as attendance edits, leave decisions, and face-data changes create audit entries.
10. **Attendance rate intent:** the UI documents `(Present + Late) / (Total - Excused)`. This is the intended formula, although several old queries do not implement it consistently.
11. **Localization and display:** English and Khmer, dark mode, responsive styling, a student dashboard heatmap, and P/T/U/E display codes are existing product requirements worth retaining.

## Bugs and architecture problems found

### Data and authentication foundation

- The old backend uses a local/direct PostgreSQL `pg.Pool` and custom bcrypt/JWT auth (`src/config/database.js`, `src/services/authService.js`). It does not use `@supabase/supabase-js`, Supabase Auth, Storage, or RLS. This is a source-of-truth mismatch with the requested rebuild.
- No Supabase environment keys are configured in the workspace. The live Supabase project and its current tables/data therefore could not be inspected during this audit.
- Existing SQL is `database/schema.sql`, not numbered migrations. It has additive statements mixed with constraint replacement. `database/seed.sql` contains comments, not usable seed data.
- Backend has no `repositories/` layer: SQL is issued from controllers and services. There is no central `AppError`/response-helper boundary, and success/error JSON shapes vary between routes.
- Startup does not centrally validate every required environment variable with a field-specific message. `server.js` relies on process values and a connection attempt.
- There is no general API/login rate limiter. Existing per-user check-in attempt tracking is narrower and does not replace route-level limits.
- No RLS or Supabase Storage buckets/policies exist in the repository. Leave attachments are kept in PostgreSQL `BYTEA`.

### Feature behavior

- Forgot-password and reset-password endpoints are explicit HTTP 503 stubs (`src/controllers/authController.js:21,25`). They do not send or consume reset links.
- Profile currently reads `/auth/me`; its submit handler only prevents submission (`frontend/js/pages/profile.js:31`). There are no update-info, avatar, or change-password operations.
- The check-in code is eight numeric digits and lasts one minute (`src/services/sessionService.js:220-230`). The required six-to-eight character ambiguity-safe alphanumeric code, letter-plus-digit rule, normalization, settings, partial unique index, and enrolled-session lookup do not exist.
- Session QR tokens last 60 seconds, not 30-second slots. Student QR tokens last 30 seconds, but no durable/printable student ID-card workflow was found.
- Attendance status handling has multiple representations: database title-case values, P/T/U/E codes, and validators accepting both. Mapping logic is repeated in `sessionService.js` and `attendanceController.js`.
- Report SQL divides by all attendance records, including Excused. Other frontend calculations subtract Excused, so dashboard/report/export rates can disagree.
- Teacher dashboard is effectively empty: `frontend/js/pages/teacher-dashboard.js` calls the role guard and sets `document.title` but loads no data.
- Kiosk exit-PIN verification is unavailable when `KIOSK_EXIT_PIN_HASH` is not configured.
- Closing a session creates Absent/Excused records without duplicates, but does not skip school holidays.
- Attendance edit reason validation applies only to session-backed records; non-session attendance edits can proceed without the required reason.
- Leave file bytes are in the database rather than private Supabase Storage. Alert generation for low attendance/consecutive absences was not found; existing notifications are event notifications such as leave decisions.
- School time-zone behavior and settings for the new code length/expiry are missing. Enabling email notifications returns 503 without a provider.
- `owner` exists in frontend pages/guards but not in the database/API role set.
- One locale key, `selectMonth`, is missing in both language files.

### Frontend lifecycle and code organization

- The API URL is hardcoded to `http://127.0.0.1:5000/api` in `frontend/js/config.js:2`, and the static server binds to loopback. This cannot serve a phone/browser using a LAN address without changes.
- The old page navigator swaps `.page-content` using `innerHTML` (`frontend/js/core/page.js`) and imports a new page module. Pages do not expose a consistent `init()`/`destroy()` contract. Several modules attach document/window listeners and timers without removing them on SPA navigation, so repeated navigation can leave stale handlers or work running.
- Shared shell, API, page modules, and components exist, but the required `services/` API boundary, dedicated DOM/format/state modules, and page lifecycle are not consistently enforced.
- Backend packages do not include Supabase, `express-rate-limit`, multer, morgan, ESLint, or Prettier. Frontend has only a development server script. No lint/format scripts or full feature smoke tests exist.

### Searches and checks

- No `Scaffold ready`, `TODO`, `FIXME`, `res.status(501)`, or `Not implemented` stub was found in application source. The password recovery/reset endpoints instead return 503.
- `console.log` remains in server/CLI startup and face-debug code. No secret key was found in frontend configuration; the frontend contains the loopback API URL.
- The 25 existing application HTML files were previously fetched and returned HTTP 200. This checks static serving only; it does not prove browser interaction or saved writes.
- Backend unit test command `npm test` passed 10 tests. They do not cover feature-level flows.
- No broken static page path was proven by the HTTP fetch. Camera permission, scan flows, responsive appearance, and real role-specific browser behavior remain unverified.

## Rebuild target structure

The rebuild should live in the existing two repo roots and use the requested separation. Old source files remain in their repos/old-version history; Round 0 did not delete or move code.

```text
attendance-tracker-backend/
  src/
    app.js
    server.js
    config/                 env.js, supabase.js
    constants/              roles.js, statuses.js, methods.js, error-codes.js
    routes/                 thin route + middleware wiring
    controllers/            HTTP request/response only
    services/               business logic
    repositories/           all Supabase queries
    validators/             route validation rules
    middleware/             auth, role-guard, validate, rate-limiter,
                            error-handler, request-id
    jobs/                   auto-close sessions, alert checks
    utils/                  app-error, responses, time, code-generator, logger
  tests/
  sql/
    migrations/             001-*.sql, 002-*.sql, ...
    reset/                  DESTRUCTIVE_reset_database.sql (never run by default)
  docs/
    OLD-RULES.md
    api.md
  .env.example

attendance-tracker-frontend/
  index.html
  login.html
  pages/*.html
  css/
    tokens.css, base.css, layout.css, components.css, print.css, pages/*.css
  js/
    config.js
    core/                   api.js, auth.js, guard.js, state.js, i18n.js,
                            theme.js, toast.js, dom.js, format.js, camera.js
    services/               auth-api.js, classes-api.js, sessions-api.js,
                            attendance-api.js, face-api.js, leave-api.js,
                            reports-api.js, settings-api.js
    components/             sidebar, topbar, modal, drawer, data-table,
                            stat-card, skeleton, empty-state, camera-panel,
                            chart-helpers
    pages/                  one module per page, each exporting init/destroy
  locales/                  en.json, km.json
  models/
  assets/
```

## Safe migration plan (Mode A)

No migration SQL was written or run in Round 0. Do not run the destructive reset file. The sequence below is a plan only and must be checked against the actual Supabase schema before implementation.

1. Confirm the authoritative data source and inspect a schema-only export/catalog from the target Supabase project. The workspace has only local PostgreSQL configuration, so a safe plan cannot yet establish whether Supabase already contains overlapping legacy tables or rows.
2. Keep every existing SQL file unchanged. Add only new numbered migrations under `sql/migrations/` and make them re-runnable with `IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, guarded policies/indexes, and idempotent backfills. Do not use `DROP` or destructive status rewrites.
3. Add the Supabase-linked profile/role/settings foundation and RLS first; ensure service-role credentials remain backend-only. Add private Storage buckets and policies for avatars/leave attachments through a new migration after verifying the Supabase Storage schema is available.
4. Add/align classes, enrollments, sessions, attendance, leave, audit, notifications, face metadata, and settings with UTC `timestamptz` and lowercase canonical attendance statuses. Avoid colliding with legacy tables until the schema inspection decides whether to extend them or create a versioned target table.
5. For any legacy attendance backfill, map `Present/Late/Absent/Excused` to `present/late/absent/excused` into a new canonical target field/table using stable source identifiers and `ON CONFLICT DO NOTHING`; leave original rows untouched. Validate counts and duplicate handling before switching application reads.
6. Treat existing local custom password hashes separately: SQL cannot safely turn them into Supabase Auth accounts. Do not copy password hashes into `auth.users`; use a verified account invitation/reset migration path if those accounts are the source of truth.
7. Add an optional `sql/reset/DESTRUCTIVE_reset_database.sql` with a prominent warning only after additive migrations are defined. Never run it or ask the user to run it unless explicitly requested.
8. Provide the exact contents of each new migration for the Supabase SQL editor, run feature tests against a non-production/test dataset first, and compare pre/post row counts before any production cutover.

## Round 0 manual verification checklist

These browser checks remain unrun; no browser-control tool was available:

1. Start the API and frontend with their documented commands; open `http://127.0.0.1:5500/login.html` and DevTools Network/Console.
2. Sign in as admin, teacher, and student separately. Confirm each role landing page and try one allowed and one forbidden page/action per role.
3. As admin, open Users, Classes, Students, Take attendance, Face kiosk, Face data, Reports, Leave requests, Notifications, Audit log, Settings, and Profile. Check loading/data/empty/error states and try disposable writes where supported.
4. As teacher, open class/session/attendance/dashboard/leave/report pages. As student, open dashboard/check-in/leave/profile pages. Verify records actually persist and refresh.
5. Test code/QR expiry and duplicate check-in, geofence inside/outside errors, face consent and deletion, leave upload/review, holiday close behavior, and each export.
6. Navigate repeatedly between pages and watch for duplicate requests/timers; leave camera pages and confirm the camera stops. Check 360 px width and dark mode.
7. Confirm no failed requests or red console errors, then reconcile dashboard/report/export totals.
