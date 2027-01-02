-- Allow administrators to have a custom editable Admin/Staff ID code.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS staff_code VARCHAR(50);

CREATE UNIQUE INDEX IF NOT EXISTS users_staff_code_lower_idx
  ON users (LOWER(staff_code))
  WHERE staff_code IS NOT NULL;
