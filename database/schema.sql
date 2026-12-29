CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  username VARCHAR(50) NOT NULL UNIQUE,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'teacher')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS students (
  id BIGSERIAL PRIMARY KEY,
  student_id VARCHAR(50) NOT NULL UNIQUE,
  full_name VARCHAR(150) NOT NULL,
  gender VARCHAR(10) CHECK (gender IN ('Male', 'Female', 'Other')),
  email VARCHAR(254),
  phone VARCHAR(30),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attendance (
  id BIGSERIAL PRIMARY KEY,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  attendance_date DATE NOT NULL,
  status VARCHAR(10) NOT NULL CHECK (status IN ('Present', 'Absent', 'Late')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT attendance_student_date_unique UNIQUE (student_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS revoked_tokens (
  token_hash CHAR(64) PRIMARY KEY,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS students_full_name_idx ON students (full_name);
CREATE INDEX IF NOT EXISTS attendance_date_status_idx ON attendance (attendance_date, status);
CREATE INDEX IF NOT EXISTS attendance_student_date_idx ON attendance (student_id, attendance_date DESC);

ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name VARCHAR(150);
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(30);
ALTER TABLE users ADD COLUMN IF NOT EXISTS language VARCHAR(2) NOT NULL DEFAULT 'en';
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'teacher', 'student'));

ALTER TABLE students ADD COLUMN IF NOT EXISTS user_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS students_user_id_unique_idx ON students (user_id) WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS classes (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  subject VARCHAR(120) NOT NULL,
  room VARCHAR(120),
  term VARCHAR(80) NOT NULL,
  schedule JSONB NOT NULL DEFAULT '{"days": []}'::jsonb,
  teacher_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS class_enrollments (
  class_id BIGINT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (class_id, student_id)
);

CREATE TABLE IF NOT EXISTS attendance_sessions (
  id BIGSERIAL PRIMARY KEY,
  class_id BIGINT NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  late_after_minutes INTEGER NOT NULL DEFAULT 10 CHECK (late_after_minutes BETWEEN 0 AND 240),
  methods_enabled JSONB NOT NULL DEFAULT '["manual"]'::jsonb,
  require_geofence BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(12) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'open', 'closed')),
  qr_nonce_hash CHAR(64),
  qr_expires_at TIMESTAMPTZ,
  created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time > start_time)
);
CREATE UNIQUE INDEX IF NOT EXISTS attendance_sessions_one_open_per_class_idx
  ON attendance_sessions (class_id) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS session_codes (
  id BIGSERIAL PRIMARY KEY,
  session_id BIGINT NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  code_hash CHAR(64) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE attendance DROP CONSTRAINT IF EXISTS attendance_student_date_unique;
ALTER TABLE attendance DROP CONSTRAINT IF EXISTS attendance_status_check;
ALTER TABLE attendance ADD CONSTRAINT attendance_status_check CHECK (status IN ('Present', 'Absent', 'Late', 'Excused'));
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS session_id BIGINT REFERENCES attendance_sessions(id) ON DELETE SET NULL;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS method VARCHAR(12) NOT NULL DEFAULT 'manual';
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS note VARCHAR(1000);
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS edited_reason VARCHAR(1000);
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS updated_by BIGINT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE attendance DROP CONSTRAINT IF EXISTS attendance_method_check;
ALTER TABLE attendance ADD CONSTRAINT attendance_method_check CHECK (method IN ('manual', 'code', 'qr', 'face'));
CREATE UNIQUE INDEX IF NOT EXISTS attendance_student_date_manual_unique_idx
  ON attendance (student_id, attendance_date) WHERE session_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS attendance_session_student_unique_idx
  ON attendance (session_id, student_id) WHERE session_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS leave_requests (
  id BIGSERIAL PRIMARY KEY,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  class_id BIGINT REFERENCES classes(id) ON DELETE SET NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason VARCHAR(2000) NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  review_note VARCHAR(1000),
  reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  attachment_name VARCHAR(255),
  attachment_type VARCHAR(120),
  attachment_data BYTEA,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date)
);
ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS attachment_name VARCHAR(255);
ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS attachment_type VARCHAR(120);
ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS attachment_data BYTEA;

CREATE TABLE IF NOT EXISTS school_settings (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  school_name VARCHAR(160) NOT NULL DEFAULT 'Attendance Tracker',
  late_after_minutes_default INTEGER NOT NULL DEFAULT 10 CHECK (late_after_minutes_default BETWEEN 0 AND 240),
  min_attendance_rate NUMERIC(5,2) NOT NULL DEFAULT 75 CHECK (min_attendance_rate BETWEEN 0 AND 100),
  face_match_threshold NUMERIC(6,3) NOT NULL DEFAULT 0.55 CHECK (face_match_threshold BETWEEN 0 AND 2),
  consecutive_absence_alert INTEGER NOT NULL DEFAULT 3 CHECK (consecutive_absence_alert BETWEEN 1 AND 365),
  geofence_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  geofence_lat DOUBLE PRECISION,
  geofence_lng DOUBLE PRECISION,
  geofence_radius_m INTEGER,
  email_notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  logo_data TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO school_settings (singleton) VALUES (TRUE) ON CONFLICT (singleton) DO NOTHING;
ALTER TABLE school_settings ADD COLUMN IF NOT EXISTS logo_data TEXT;

CREATE TABLE IF NOT EXISTS school_holidays (
  date DATE PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(120) NOT NULL,
  entity VARCHAR(80) NOT NULL,
  entity_id VARCHAR(80),
  old_values JSONB,
  new_values JSONB,
  reason VARCHAR(1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS reason VARCHAR(1000);
CREATE INDEX IF NOT EXISTS audit_logs_created_at_idx ON audit_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(160) NOT NULL,
  message VARCHAR(1000) NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS notifications_user_created_idx ON notifications (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS checkin_attempts (
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action VARCHAR(32) NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, action)
);

CREATE TABLE IF NOT EXISTS face_credentials (
  student_id BIGINT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  descriptors JSONB NOT NULL,
  consent_at TIMESTAMPTZ NOT NULL,
  created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (jsonb_typeof(descriptors) = 'array')
);

CREATE TABLE IF NOT EXISTS face_challenges (
  token_hash CHAR(64) PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id BIGINT NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  challenge VARCHAR(16) NOT NULL CHECK (challenge IN ('blink', 'turn_left', 'turn_right')),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
