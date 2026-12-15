-- Official JSS 1–3 subject list (general — every JSS student takes all of them).
-- Mathematics and Business Studies already exist and are reused; the other ten
-- are created with the exact curriculum names. Ords follow the official order.
INSERT INTO app.subjects (name, code, ord) VALUES
  ('English Studies', 'ENS', 1),
  ('Physical and Health Education (PHE)', 'PHE', 3),
  ('Christian Religious Studies (CRS)', 'CRS', 4),
  ('Islamic Studies', 'ISL', 5),
  ('Nigerian History', 'NGH', 6),
  ('Social and Citizenship Studies', 'SCS', 7),
  ('Cultural and Creative Arts (CCA)', 'CCA', 8),
  ('Livestock Farming', 'LFS', 9),
  ('Intermediate Science', 'ISC', 10),
  ('Digital Technologies', 'DGT', 11)
ON CONFLICT (name) DO NOTHING;

-- JSS 1–3 offer exactly this list, as core subjects for everyone (no departments).
DELETE FROM app.class_subjects
 WHERE class_id IN (SELECT id FROM app.classes WHERE name IN ('JSS 1', 'JSS 2', 'JSS 3'));

INSERT INTO app.class_subjects (class_id, subject_id)
SELECT c.id, s.id
  FROM app.classes c
  JOIN app.subjects s ON s.name IN (
    'English Studies', 'Mathematics', 'Physical and Health Education (PHE)',
    'Christian Religious Studies (CRS)', 'Islamic Studies', 'Nigerian History',
    'Social and Citizenship Studies', 'Cultural and Creative Arts (CCA)',
    'Livestock Farming', 'Intermediate Science', 'Digital Technologies', 'Business Studies')
 WHERE c.name IN ('JSS 1', 'JSS 2', 'JSS 3')
ON CONFLICT (class_id, subject_id, COALESCE(department_id, 0)) DO NOTHING;
