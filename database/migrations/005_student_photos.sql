ALTER TABLE students
  ADD COLUMN IF NOT EXISTS photo_consent_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS student_photos (
  student_id BIGINT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  mime_type TEXT NOT NULL CHECK (mime_type = 'image/jpeg'),
  data BYTEA NOT NULL CHECK (octet_length(data) <= 51200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
