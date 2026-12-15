-- Let a teacher be really deleted. Score/attendance/behaviour rows keep their
-- data and simply lose the "who entered it" pointer (SET NULL); login sessions,
-- subject claims and form-teacher rows already cascade away with the account.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT con.conname, con.conrelid::regclass AS tbl, att.attname AS col
      FROM pg_constraint con
      JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = ANY (con.conkey)
     WHERE con.contype = 'f'
       AND con.confrelid = 'app.users'::regclass
       AND con.confdeltype = 'a'
       AND NOT att.attnotnull
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES app.users(id) ON DELETE SET NULL', r.tbl, r.conname, r.col);
  END LOOP;
END $$;
