-- Teacher-confirmed attendance from the live face kiosk has its own audit method.
ALTER TABLE attendance ALTER COLUMN method TYPE VARCHAR(32);
ALTER TABLE attendance DROP CONSTRAINT IF EXISTS attendance_method_check;
ALTER TABLE attendance ADD CONSTRAINT attendance_method_check
  CHECK (method IN ('manual', 'code', 'qr', 'face', 'face_manual_confirm'));
