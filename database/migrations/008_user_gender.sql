-- Store gender on user accounts so admin and teacher profiles keep their gender.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS gender VARCHAR(10) CHECK (gender IN ('Male', 'Female', 'Other'));

UPDATE users u
SET gender = s.gender
FROM students s
WHERE s.user_id = u.id
  AND u.gender IS NULL
  AND s.gender IS NOT NULL;
