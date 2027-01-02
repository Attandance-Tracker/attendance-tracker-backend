-- Keep linked student roster details aligned with the student login account.
UPDATE students AS s
SET full_name = u.full_name,
    email = u.email
FROM users AS u
WHERE u.id = s.user_id
  AND u.role = 'student'
  AND (s.full_name IS DISTINCT FROM u.full_name OR s.email IS DISTINCT FROM u.email);
