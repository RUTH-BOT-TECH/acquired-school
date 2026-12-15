-- Student logins: every student can have their own account (username +
-- password) and sign in to see their own report card. Accounts are created
-- by the admin/principal ("Create logins") — never self-signup.
ALTER TABLE app.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE app.users ADD CONSTRAINT users_role_check
  CHECK (role IN ('super_admin', 'principal', 'teacher', 'student'));

ALTER TABLE app.users ADD COLUMN student_id INTEGER UNIQUE
  REFERENCES app.students(id) ON DELETE CASCADE;
