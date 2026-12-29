BEGIN;

-- Keep existing face-api.js rows intact. They remain tagged as legacy and are
-- excluded from Human FaceRes matching until the student re-enrols.
ALTER TABLE face_credentials
  ADD COLUMN IF NOT EXISTS model TEXT NOT NULL DEFAULT 'face-api-128',
  ADD COLUMN IF NOT EXISTS dim INTEGER NOT NULL DEFAULT 128,
  ADD COLUMN IF NOT EXISTS quality JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS sample_count SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS embedding_enc BYTEA;

UPDATE face_credentials
SET sample_count = jsonb_array_length(descriptors)::smallint
WHERE sample_count = 0 AND jsonb_typeof(descriptors) = 'array';

ALTER TABLE attendance ADD COLUMN IF NOT EXISTS face_metadata JSONB;

DO $$
DECLARE
  margin_column_exists BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema=current_schema() AND table_name='school_settings' AND column_name='face_match_margin'
  ) INTO margin_column_exists;
  IF NOT margin_column_exists THEN
    ALTER TABLE school_settings ADD COLUMN face_match_margin NUMERIC(5,3) NOT NULL DEFAULT 0.05;
    -- The original singleton row was created with the old 0.55 default (or a
    -- user-configured distance above 1). Move those distance settings to the
    -- new cosine-similarity placeholder; keep existing 0..1 custom values.
    UPDATE school_settings SET face_match_threshold=0.45
    WHERE singleton=TRUE AND (face_match_threshold=0.55 OR face_match_threshold>1);
  END IF;
END $$;

ALTER TABLE school_settings ALTER COLUMN face_match_threshold SET DEFAULT 0.45;

ALTER TABLE school_settings DROP CONSTRAINT IF EXISTS school_settings_face_match_threshold_check;
ALTER TABLE school_settings ADD CONSTRAINT school_settings_face_match_threshold_check
  CHECK (face_match_threshold BETWEEN 0 AND 1);

ALTER TABLE school_settings DROP CONSTRAINT IF EXISTS school_settings_face_match_margin_check;
ALTER TABLE school_settings ADD CONSTRAINT school_settings_face_match_margin_check
  CHECK (face_match_margin BETWEEN 0 AND 1);

COMMIT;
