-- Additive migration: stores only a private relative avatar path in the user row.
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_path TEXT;
