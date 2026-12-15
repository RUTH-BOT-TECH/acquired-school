-- SS departments (Science / Arts / Commercial).
-- Each SS student can belong to one department; subjects can be mapped per
-- department. A class_subjects row with department_id NULL is a subject for
-- EVERY student of the class (core subjects, and all JSS/primary subjects).
CREATE TABLE app.departments (
  id serial PRIMARY KEY,
  name text NOT NULL UNIQUE,
  ord int NOT NULL DEFAULT 0
);
INSERT INTO app.departments (name, ord) VALUES ('Science', 1), ('Arts', 2), ('Commercial', 3);

ALTER TABLE app.students ADD COLUMN department_id int REFERENCES app.departments(id);
ALTER TABLE app.class_subjects ADD COLUMN department_id int REFERENCES app.departments(id);

-- one row per (class, subject, department) — a subject may serve several
-- departments (e.g. Economics in Arts and Commercial) or everyone (core)
ALTER TABLE app.class_subjects DROP CONSTRAINT class_subjects_pkey;
CREATE UNIQUE INDEX class_subjects_class_subject_dept_uq
  ON app.class_subjects (class_id, subject_id, COALESCE(department_id, 0));
