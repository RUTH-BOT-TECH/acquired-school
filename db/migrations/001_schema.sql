-- ============================================================================
-- ACQUIRED EDUCATIONAL CONSULT — School Management & Result Portal
-- Migration 001 — schema
--
-- Everything lives in the `app` schema so it never collides with Supabase's
-- own `auth` / `storage` schemas. All statements are idempotent: running this
-- file twice is harmless.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS app;

-- Belt and braces: Supabase exposes `public` and the `anon` role has opinions
-- about it. Nothing in `app` is reachable with the anon key.
REVOKE ALL ON SCHEMA app FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA app FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA app FROM authenticated';
  END IF;
END $$;

-- ---------------------------------------------------------------- settings --
CREATE TABLE IF NOT EXISTS app.settings (
  key   TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------- sessions & terms --
CREATE TABLE IF NOT EXISTS app.sessions (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,             -- e.g. '2026/2027'
  starts_on  DATE,
  ends_on    DATE,
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  archived   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS sessions_one_current
  ON app.sessions ((is_current)) WHERE is_current;

CREATE TABLE IF NOT EXISTS app.terms (
  id                 SERIAL PRIMARY KEY,
  session_id         INTEGER NOT NULL REFERENCES app.sessions(id) ON DELETE CASCADE,
  number             SMALLINT NOT NULL CHECK (number BETWEEN 1 AND 3),
  opens_on           DATE,
  closes_on          DATE,
  next_resumption_on DATE,
  is_current         BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (session_id, number)
);
CREATE UNIQUE INDEX IF NOT EXISTS terms_one_current
  ON app.terms ((is_current)) WHERE is_current;

-- ------------------------------------------------------- classes and arms ---
CREATE TABLE IF NOT EXISTS app.classes (
  id      SERIAL PRIMARY KEY,
  name    TEXT NOT NULL UNIQUE,                -- 'Basic 1' … 'SS 3'
  section TEXT NOT NULL CHECK (section IN ('primary', 'junior', 'senior')),
  ord     INTEGER NOT NULL,
  UNIQUE (ord)
);

CREATE TABLE IF NOT EXISTS app.arms (
  id       SERIAL PRIMARY KEY,
  class_id INTEGER NOT NULL REFERENCES app.classes(id) ON DELETE CASCADE,
  name     TEXT NOT NULL,
  UNIQUE (class_id, name)
);

-- --------------------------------------------------------------- subjects ---
CREATE TABLE IF NOT EXISTS app.subjects (
  id   SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  code TEXT,
  ord  INTEGER NOT NULL DEFAULT 0
);

-- which subjects are taken at which class level
CREATE TABLE IF NOT EXISTS app.class_subjects (
  class_id   INTEGER NOT NULL REFERENCES app.classes(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES app.subjects(id) ON DELETE CASCADE,
  PRIMARY KEY (class_id, subject_id)
);

-- ------------------------------------------------------------------ users ---
CREATE TABLE IF NOT EXISTS app.users (
  id            SERIAL PRIMARY KEY,
  role          TEXT NOT NULL CHECK (role IN ('super_admin', 'principal', 'teacher')),
  username      TEXT NOT NULL UNIQUE,
  full_name     TEXT NOT NULL,
  email         TEXT,
  phone         TEXT,
  staff_no      TEXT,
  password_hash TEXT NOT NULL,
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.auth_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_tokens_user ON app.auth_tokens (user_id);

CREATE TABLE IF NOT EXISTS app.login_attempts (
  id         BIGSERIAL PRIMARY KEY,
  username   TEXT,
  ip         TEXT,
  ok         BOOLEAN NOT NULL,
  at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_at ON app.login_attempts (at);

-- teacher → subject → class → arm, per academic session
CREATE TABLE IF NOT EXISTS app.teacher_assignments (
  id          SERIAL PRIMARY KEY,
  teacher_id  INTEGER NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  subject_id  INTEGER NOT NULL REFERENCES app.subjects(id) ON DELETE CASCADE,
  class_id    INTEGER NOT NULL REFERENCES app.classes(id) ON DELETE CASCADE,
  arm_id      INTEGER REFERENCES app.arms(id) ON DELETE CASCADE,   -- NULL = whole class
  session_id  INTEGER NOT NULL REFERENCES app.sessions(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (teacher_id, subject_id, class_id, arm_id, session_id)
);
CREATE INDEX IF NOT EXISTS teacher_assignments_teacher ON app.teacher_assignments (teacher_id, session_id);

-- form teacher (writes class-teacher comments for a class/arm)
CREATE TABLE IF NOT EXISTS app.form_teachers (
  session_id INTEGER NOT NULL REFERENCES app.sessions(id) ON DELETE CASCADE,
  class_id   INTEGER NOT NULL REFERENCES app.classes(id) ON DELETE CASCADE,
  arm_id     INTEGER NOT NULL REFERENCES app.arms(id) ON DELETE CASCADE,
  teacher_id INTEGER NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  PRIMARY KEY (session_id, class_id, arm_id)
);

-- --------------------------------------------------------------- students ---
CREATE TABLE IF NOT EXISTS app.students (
  id             SERIAL PRIMARY KEY,
  admission_no   TEXT NOT NULL UNIQUE,
  full_name      TEXT NOT NULL,
  dob            DATE,
  gender         TEXT CHECK (gender IN ('male', 'female')),
  class_id       INTEGER NOT NULL REFERENCES app.classes(id),
  arm_id         INTEGER NOT NULL REFERENCES app.arms(id),
  guardian_name  TEXT,
  guardian_phone TEXT,
  guardian_email TEXT,
  address        TEXT,
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'graduated', 'withdrawn')),
  photo          BYTEA,
  photo_mime     TEXT,
  is_demo        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS students_class ON app.students (class_id, arm_id, status);

-- enrolment per session: the historical record of where a student sat
CREATE TABLE IF NOT EXISTS app.enrollments (
  id         SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES app.students(id) ON DELETE CASCADE,
  session_id INTEGER NOT NULL REFERENCES app.sessions(id) ON DELETE CASCADE,
  class_id   INTEGER NOT NULL REFERENCES app.classes(id),
  arm_id     INTEGER NOT NULL REFERENCES app.arms(id),
  UNIQUE (student_id, session_id)
);

-- ----------------------------------------------------------------- scores ---
CREATE TABLE IF NOT EXISTS app.scores (
  id           SERIAL PRIMARY KEY,
  student_id   INTEGER NOT NULL REFERENCES app.students(id) ON DELETE CASCADE,
  subject_id   INTEGER NOT NULL REFERENCES app.subjects(id) ON DELETE CASCADE,
  term_id      INTEGER NOT NULL REFERENCES app.terms(id) ON DELETE CASCADE,
  ca1          NUMERIC(5,2),
  ca2          NUMERIC(5,2),
  exam         NUMERIC(5,2),
  submitted    BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_by INTEGER REFERENCES app.users(id),
  submitted_at TIMESTAMPTZ,
  entered_by   INTEGER REFERENCES app.users(id),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, subject_id, term_id)
);
CREATE INDEX IF NOT EXISTS scores_term ON app.scores (term_id, subject_id);

CREATE TABLE IF NOT EXISTS app.score_audit (
  id         BIGSERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL,
  subject_id INTEGER NOT NULL,
  term_id    INTEGER NOT NULL,
  actor_id   INTEGER,
  actor_role TEXT,
  action     TEXT NOT NULL,                     -- 'enter' | 'edit' | 'submit' | 'recall' | 'amend_published'
  old_values JSONB,
  new_values JSONB,
  reason     TEXT,
  at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS score_audit_student ON app.score_audit (student_id, term_id);

-- ---------------------------------------------------------------- grading ---
CREATE TABLE IF NOT EXISTS app.grading_scales (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  is_default BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS app.grade_bands (
  id       SERIAL PRIMARY KEY,
  scale_id INTEGER NOT NULL REFERENCES app.grading_scales(id) ON DELETE CASCADE,
  min_mark NUMERIC(5,2) NOT NULL,
  max_mark NUMERIC(5,2) NOT NULL,
  grade    TEXT NOT NULL,
  remark   TEXT NOT NULL,
  CHECK (min_mark <= max_mark)
);

-- ------------------------------------------------------------- attendance ---
CREATE TABLE IF NOT EXISTS app.attendance (
  id          BIGSERIAL PRIMARY KEY,
  student_id  INTEGER NOT NULL REFERENCES app.students(id) ON DELETE CASCADE,
  term_id     INTEGER NOT NULL REFERENCES app.terms(id) ON DELETE CASCADE,
  day         DATE NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
  recorded_by INTEGER REFERENCES app.users(id),
  UNIQUE (student_id, term_id, day)
);
CREATE INDEX IF NOT EXISTS attendance_term ON app.attendance (term_id, student_id);

-- ------------------------------------------- affective / psychomotor items ---
CREATE TABLE IF NOT EXISTS app.rating_items (
  id     SERIAL PRIMARY KEY,
  domain TEXT NOT NULL CHECK (domain IN ('affective', 'psychomotor')),
  item   TEXT NOT NULL,
  ord    INTEGER NOT NULL DEFAULT 0,
  UNIQUE (domain, item)
);

CREATE TABLE IF NOT EXISTS app.behaviour (
  id          BIGSERIAL PRIMARY KEY,
  student_id  INTEGER NOT NULL REFERENCES app.students(id) ON DELETE CASCADE,
  term_id     INTEGER NOT NULL REFERENCES app.terms(id) ON DELETE CASCADE,
  domain      TEXT NOT NULL CHECK (domain IN ('affective', 'psychomotor')),
  item_id     INTEGER NOT NULL REFERENCES app.rating_items(id) ON DELETE CASCADE,
  rating      SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  assessed_by INTEGER REFERENCES app.users(id),
  assessed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, term_id, item_id)
);

-- ------------------------------------------------------------- result PINs --
-- Only the hash is stored. The plain PIN exists once, in the response that
-- generated it, for the administrator to print and hand out.
CREATE TABLE IF NOT EXISTS app.result_pins (
  id           SERIAL PRIMARY KEY,
  pin_hash     TEXT NOT NULL UNIQUE,
  student_id   INTEGER REFERENCES app.students(id) ON DELETE SET NULL,
  session_id   INTEGER REFERENCES app.sessions(id) ON DELETE SET NULL,
  term_id      INTEGER REFERENCES app.terms(id) ON DELETE SET NULL,
  batch        TEXT,
  active       BOOLEAN NOT NULL DEFAULT TRUE,
  uses         INTEGER NOT NULL DEFAULT 0,
  last_used_at TIMESTAMPTZ,
  created_by   INTEGER REFERENCES app.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS result_pins_student ON app.result_pins (student_id);
CREATE INDEX IF NOT EXISTS result_pins_term ON app.result_pins (term_id);

-- rate limiting for the public result checker
CREATE TABLE IF NOT EXISTS app.check_attempts (
  id           BIGSERIAL PRIMARY KEY,
  admission_no TEXT,
  ip           TEXT,
  ok           BOOLEAN NOT NULL,
  at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS check_attempts_at ON app.check_attempts (at);

-- ------------------------------------------------------- result approvals ---
CREATE TABLE IF NOT EXISTS app.result_approvals (
  id                 SERIAL PRIMARY KEY,
  student_id         INTEGER NOT NULL REFERENCES app.students(id) ON DELETE CASCADE,
  term_id            INTEGER NOT NULL REFERENCES app.terms(id) ON DELETE CASCADE,
  status             TEXT NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft', 'submitted', 'returned', 'approved', 'published')),
  teacher_comment    TEXT,
  principal_comment  TEXT,
  return_reason      TEXT,
  submitted_by       INTEGER REFERENCES app.users(id),
  submitted_at       TIMESTAMPTZ,
  reviewed_by        INTEGER REFERENCES app.users(id),
  reviewed_at        TIMESTAMPTZ,
  published_by       INTEGER REFERENCES app.users(id),
  published_at       TIMESTAMPTZ,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, term_id)
);
CREATE INDEX IF NOT EXISTS result_approvals_term ON app.result_approvals (term_id, status);

-- -------------------------------------------------------------- audit log ---
CREATE TABLE IF NOT EXISTS app.audit_log (
  id        BIGSERIAL PRIMARY KEY,
  actor_id  INTEGER,
  actor     TEXT,
  role      TEXT,
  action    TEXT NOT NULL,
  entity    TEXT,
  entity_id TEXT,
  detail    JSONB,
  ip        TEXT,
  at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_log_at ON app.audit_log (at DESC);

-- Row-level security: enabled everywhere, with no policies. The API is the
-- only door, and it connects as the table owner, which bypasses RLS.
DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'app' LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
