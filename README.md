# Attendance Tracker Backend

Express and PostgreSQL API for the static HTML frontend.

## Setup

Requirements: Node.js 20+ and PostgreSQL.

```sh
npm install
```

Create a database and `backend/.env`, then set the database details and a
random `JWT_SECRET` of at least 32 characters. Apply the additive schema
and create an administrator interactively. The migration command applies the
base schema and numbered, additive migrations in `database/migrations/`:

```sh
npm run db:migrate
npm run create-admin
```

Keep `.env` private. For production PostgreSQL TLS, configure the database and
set `DB_SSL=true`.

### Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | No | API port; defaults to `5000`. |
| `NODE_ENV` | No | Runtime mode. |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Yes | PostgreSQL connection. |
| `DB_SSL` | No | Set `true` to verify PostgreSQL TLS. |
| `JWT_SECRET` | Yes | Random secret with at least 32 characters. |
| `JWT_EXPIRES_IN` | No | Access-token lifetime; defaults to `24h`. |
| `CORS_ORIGINS` | Yes for browser use | Comma-separated exact frontend origins; no wildcard. |
| `UPLOAD_DIR` | No | Private storage for protected uploads. |
| `FACE_ENCRYPTION_KEY` | Recommended | Base64 for exactly 32 random bytes; AES-256-GCM key for new face samples. Keep it stable and private. |
| `KIOSK_EXIT_PIN_HASH` | No | Bcrypt hash for the kiosk exit PIN; unset disables PIN exit. |

`face_match_threshold` and `face_match_margin` are stored in PostgreSQL and
changed through Settings. Do not put them in `.env`.

## Run and verify

```sh
npm run dev
```

The API listens on port `5000` by default. Open
[http://localhost:5000](http://localhost:5000) or check
[http://localhost:5000/api/health](http://localhost:5000/api/health).
Configure `CORS_ORIGINS` with exact frontend origins, such as
`http://localhost:5500,http://127.0.0.1:5500`. In development, a frontend on
port `5500` is also accepted when it uses the same hostname as the API, so a
changing LAN address does not need a CORS edit. Production still requires exact
origins in `CORS_ORIGINS`. Do not use a wildcard.

The frontend API URL is set once in `frontend/js/config.js`.

## Authentication and access

`POST /api/auth/login` accepts `{ username, password }` (username or email) and
returns `{ token, refresh_token, user }`. Send the access token as
`Authorization: Bearer <token>`. `POST /api/auth/refresh` rotates a refresh token
and rejects reuse. Profile fields use `PATCH /api/auth/me`; password changes use
`PUT /api/auth/me/password` and revoke existing tokens. `POST /api/auth/logout`
revokes the access and supplied refresh token.

Roles are `admin`, `teacher`, and `student`. Administrators manage users,
settings, and audit history. Teachers are scoped to their classes. Student
accounts are linked to one student record and can only access their own
attendance, leave requests, and notifications. Student records linked to an
account cannot be deleted until that account is unlinked.

## API groups

| Route group | Main use |
| --- | --- |
| `/api/auth` | Login, current account, logout, password-recovery status |
| `/api/users` | Admin account management and CSV import |
| `/api/students` | Student records, search, and class-membership filters |
| `/api/classes`, `/api/enrollments` | Class schedules, rosters, enrollment and CSV import |
| `/api/sessions` | Session scheduling, roster, six-character letter/number codes, QR rotation, start and close |
| `/api/attendance` | Manual marks, history, code/QR/face check-in and CSV source data |
| `/api/face` | Consented Human FaceRes enrollment, calibration, face status, legacy liveness challenge and kiosk PIN verification |
| `/api/leave` | Student leave requests, protected attachments, staff review |
| `/api/settings` | School rules, geofence, logo, and holidays |
| `/api/notifications` | Per-account notifications, read state, and deletion |
| `/api/audit-logs` | Admin-only audit history |
| `/api/dashboard`, `/api/reports` | Role-scoped daily totals, student summaries, monthly class sheets, CSV export |

See [the frontend API contract](../frontend/API-CONTRACT.md) for request and
response shapes.

### Human face requests

`POST /api/face/register` takes `{ consent: true, model: "human-faceres",
student_id?, photo_consent?: boolean, photo_base64?: string,
samples: [{ embedding: number[1024], quality: object }, ...] }`.
It requires 1 to 5 finite embeddings. Students enroll themselves; an admin or
the assigned teacher supplies `student_id` to enroll a student. Photo storage
has separate optional consent. When granted, the browser sends only a JPEG
thumbnail capped at 256 by 256 pixels and 50 KB; uploads and camera frames are
not retained. `GET`, `PUT`, and `DELETE /api/students/:id/photo` are
authenticated and permission-scoped. Removing a photo does not remove face
embeddings, and deleting a student cascades to the photo row.

`POST /api/attendance/check-in/face` takes
`{ session_id, embedding: number[1024], model: "human-faceres", liveness:
{ real, live }, mode: "self" | "class" }`. Students use `self`; an admin or
assigned teacher uses `class`. Responses include the matched student, Present
or Late status, timestamp, similarity score, and duplicate flag. They never
include stored embeddings.

`POST /api/face/calibrate` is admin-only. It takes a class ID and labeled
Human embeddings generated from local test photos. The server compares each
test vector with that student's enrolled samples and the strongest different
student candidate. It returns scores only; it does not persist test vectors or
return embeddings. The calibration page suggests a threshold just above the
highest different-person score and enables saving only when the sample set has
zero wrong matches and retains at least one genuine match.
`POST /api/attendance/check-in/face/manual-confirm` records a staff-confirmed
kiosk mark with method `face_manual_confirm` and an audit event.

## Security details

- CORS uses an exact origin allowlist. Authentication uses bearer tokens; no
  cross-origin cookies are enabled.
- Code check-in displays six-character ambiguity-safe codes in three-and-three
  groups, normalizes case and separators, and locks for five minutes after five
  failures. QR tokens expire and are rotated per session.
- Check-in identity comes from the signed-in student account or a staff-scanned
  short-lived student QR. The backend checks class enrollment and required
  geofence distance.
- Face enrollment accepts 1 to 5 Human FaceRes samples (1024 values each) only
  after explicit consent. Existing 128-value face-api.js records are preserved
  and marked `Re-enroll required`; the Human matcher ignores them. Camera frames
  are never sent to or stored by the backend.
- Set `FACE_ENCRYPTION_KEY` to a base64-encoded 32-byte key to encrypt embedding
  samples at rest with AES-256-GCM. The key is validated during server startup.
  Keep the key stable and backed up: encrypted face samples cannot be decrypted
  if the key is lost or changed. Records already enrolled before setting the
  key remain unencrypted until they are re-enrolled. If unset, new embedding
  arrays are stored in PostgreSQL JSONB without encryption.
- Human class face check-in matches normalized embeddings with cosine similarity
  and a best-versus-second-best margin. The defaults (`0.45` similarity and
  `0.05` margin) are placeholders until calibration. Reported browser liveness
  scores are checked and stored for audit but are not trustworthy proof by
  themselves: a modified browser can submit fabricated embeddings and scores.
  Teacher/kiosk authentication and open-session/enrollment checks reduce abuse;
  sensitive classes can also require a code or QR check-in.
- The kiosk exit PIN is disabled unless `KIOSK_EXIT_PIN_HASH` is configured with
  a bcrypt hash. Password recovery and reset return `503` until an email
  delivery provider is configured; they do not report a fake successful send.
- Leave attachments are served only through authenticated routes.

Browser geolocation can be spoofed by a modified client. Geofence checks are a
useful location filter, not proof of physical presence.

## Tests

`npm test` runs the non-destructive route coverage check against the one
application database configured by `DB_NAME`. It does not reset the database.
The full API integration suite is separate (`npm run test:api`) and requires an
explicitly configured disposable database ending in `_test`; it refuses to run
against the application database. Skip that suite if you want to keep only one
database.

```sh
npm test
```

The full API suite uses fixed 1024-value face vectors; it does not load Human,
a camera, or model files.
