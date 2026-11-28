BEGIN;
CREATE TABLE IF NOT EXISTS staff_roles (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80)
);
CREATE UNIQUE INDEX IF NOT EXISTS staff_roles_normalized_name ON staff_roles(lower(name));
ALTER TABLE employees ADD COLUMN IF NOT EXISTS job_role bigint REFERENCES staff_roles(id);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS pay_type text NOT NULL DEFAULT 'monthly' CHECK (pay_type IN ('monthly','daily'));
ALTER TABLE employees ADD COLUMN IF NOT EXISTS overtime_rate bigint NOT NULL DEFAULT 0 CHECK (overtime_rate>=0);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_name text NOT NULL DEFAULT '';
ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_branch text NOT NULL DEFAULT '';
ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_account text NOT NULL DEFAULT '';
ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_holder text NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS staff_attendance (
 employee bigint NOT NULL REFERENCES employees(id), day date NOT NULL,
 overtime_minutes integer NOT NULL DEFAULT 0 CHECK (overtime_minutes BETWEEN 0 AND 1440),
 PRIMARY KEY(employee,day)
);
CREATE TABLE IF NOT EXISTS staff_advances (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 employee bigint NOT NULL REFERENCES employees(id), day date NOT NULL,
 amount bigint NOT NULL CHECK (amount>0), note text NOT NULL DEFAULT '', actor text NOT NULL
);
ALTER TABLE staff_advances ADD COLUMN IF NOT EXISTS token uuid UNIQUE;
CREATE INDEX IF NOT EXISTS staff_advances_period ON staff_advances(employee,day);
ALTER TABLE payroll ADD COLUMN IF NOT EXISTS generated boolean NOT NULL DEFAULT false;
ALTER TABLE payroll ADD COLUMN IF NOT EXISTS attendance_days integer NOT NULL DEFAULT 0;
ALTER TABLE payroll ADD COLUMN IF NOT EXISTS overtime_minutes integer NOT NULL DEFAULT 0;
ALTER TABLE staff_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_advances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON staff_roles,staff_attendance,staff_advances FROM anon,authenticated;
COMMIT;
