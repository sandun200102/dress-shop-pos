BEGIN;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS archived_at timestamptz;
COMMIT;
