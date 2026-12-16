-- Admin-controlled class visibility. Real class registers arrive one at a
-- time, so a class can be switched off the portal until its students are
-- loaded, then switched back on. Hidden classes stay in the system (subjects,
-- settings) but stop showing for teachers until the admin turns them on.
ALTER TABLE app.classes ADD COLUMN IF NOT EXISTS hidden boolean NOT NULL DEFAULT false;
