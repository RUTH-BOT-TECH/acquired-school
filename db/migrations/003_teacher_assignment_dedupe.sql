-- Dedupe teacher assignments and make "NULL arm = whole class" unique.
--
-- The table's UNIQUE (teacher_id, subject_id, class_id, arm_id, session_id)
-- treats NULL arm_id as distinct from every other NULL (standard SQL), so
-- whole-class assignments (arm_id IS NULL) could be inserted over and over.
-- The seed's ON CONFLICT DO NOTHING then never fired and each run duplicated
-- the rows. Keep the earliest row of each identity and add a partial unique
-- index that covers the NULL case explicitly.

DELETE FROM app.teacher_assignments a
 USING app.teacher_assignments b
 WHERE a.id > b.id
   AND a.teacher_id = b.teacher_id
   AND a.subject_id = b.subject_id
   AND a.class_id = b.class_id
   AND a.session_id = b.session_id
   AND COALESCE(a.arm_id, -1) = COALESCE(b.arm_id, -1);

CREATE UNIQUE INDEX IF NOT EXISTS teacher_assignments_identity
  ON app.teacher_assignments
  (teacher_id, subject_id, class_id, session_id, COALESCE(arm_id, -1));
