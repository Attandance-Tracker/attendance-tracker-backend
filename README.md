# Attendance Tracker Backend

REST API built with Node.js, Express, and PostgreSQL. All student, attendance, dashboard, and report endpoints require a bearer token. Administrators can manage students; administrators and teachers can record attendance and view data. Accounts are provisioned locally rather than through a public registration route.

## Requirements

- Node.js 20+
- PostgreSQL

## Setup

From this directory:

```sh
npm install
```

Create a PostgreSQL database named `attendance_tracker`, then apply the schema:

```sh
npm run db:migrate
```

Copy `.env.example` to `.env` and set the database values and a random `JWT_SECRET` of at least 32 characters. Keep `.env` out of source control. For production database TLS, configure PostgreSQL and set `DB_SSL=true`.

Create the first administrator interactively (password input is hidden in a terminal):

```sh
npm run create-admin
```

The script can also create a teacher; choose `teacher` when prompted. It never writes a default password or account to the seed data.

## Run

```sh
npm run dev
npm start
```

The API listens on port `5000` by default. Open [http://localhost:5000](http://localhost:5000) in a browser for a simple connection status page; [http://localhost:5000/api/health](http://localhost:5000/api/health) returns the health status as JSON. Configure `CORS_ORIGINS` as a comma-separated list of trusted frontend origins.

## Authentication

`POST /api/auth/login` accepts `username` (username or email) and `password`, returning `{ "token": "...", "user": {...} }`. Send the token as `Authorization: Bearer <token>`. `GET /api/auth/me` returns the authenticated user. `POST /api/auth/logout` revokes the presented token until it expires; clients should discard the token after logout.

Roles are `admin` and `teacher`. Only administrators can create, update, and delete students. Both roles can view students, manage attendance, and view dashboard/report data.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Health check |
| POST | `/api/auth/login` | Login |
| GET | `/api/auth/me` | Current user |
| POST | `/api/auth/logout` | Revoke bearer token |
| GET, POST | `/api/students` | List/search or create students |
| GET, PUT, DELETE | `/api/students/:id` | Read or manage a student |
| GET | `/api/attendance` | List records |
| GET | `/api/attendance/history` | Attendance history |
| POST | `/api/attendance` | Record attendance |
| PUT | `/api/attendance/:id` | Update status |
| GET | `/api/dashboard` | Daily dashboard |
| GET | `/api/reports` | Class/student summary |
| GET | `/api/reports/student/:id` | Individual report and history |
| GET | `/api/reports/export` | CSV export |

Student list supports `?search=`. Attendance and report endpoints accept optional `date`, `from`, `to`, `status`, and `student_id` filters as applicable. Dates use `YYYY-MM-DD`; attendance status values are `Present`, `Absent`, and `Late`. The attendance percentage treats both `Present` and `Late` as attending and is computed against total enrolled students. Unrecorded students are reported separately.


Database access uses parameterized SQL. Attendance has a unique constraint per student and date; duplicate records return HTTP 409. Student deletion is restricted when attendance history exists.

## Tests

```sh
npm test
```
