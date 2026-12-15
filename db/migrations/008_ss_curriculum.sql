-- SS 1–3 curriculum: general (core) subjects + Science / Arts / Commercial
-- department subjects, in the school's official order. Economics and Biology
-- appear in several departments — the mapping supports that.
-- Also adds class_subjects.ord so each class/department keeps its own order.

-- 'Accounting' is the curriculum name; the row previously carried the older label.
UPDATE app.subjects SET name = 'Accounting' WHERE name = 'Financial Accounting';

INSERT INTO app.subjects (name, code, ord) VALUES
  ('General Mathematics', 'GMA', 22),
  ('Citizenship and Heritage Studies', 'CHS', 23),
  ('Agriculture', 'AGN', 24),
  ('Commerce', 'COM', 25),
  ('Marketing', 'MKT', 26)
ON CONFLICT (name) DO NOTHING;

-- per-class display order for report cards
ALTER TABLE app.class_subjects ADD COLUMN ord int;
UPDATE app.class_subjects cs SET ord = s.ord FROM app.subjects s
 WHERE cs.subject_id = s.id AND cs.ord IS NULL;

-- rebuild the SS mappings from the official lists
DELETE FROM app.class_subjects
 WHERE class_id IN (SELECT id FROM app.classes WHERE name IN ('SS 1', 'SS 2', 'SS 3'));

INSERT INTO app.class_subjects (class_id, subject_id, department_id, ord)
SELECT c.id, s.id, v.dept, v.ord
  FROM app.classes c
  JOIN (VALUES
    ('English Language',                  NULL::int, 1),
    ('General Mathematics',               NULL::int, 2),
    ('Citizenship and Heritage Studies',  NULL::int, 3),
    ('Digital Technologies',              NULL::int, 4),
    ('Livestock Farming',                 NULL::int, 5),
    ('Biology',                           1, 6),   -- Science
    ('Chemistry',                         1, 7),
    ('Physics',                           1, 8),
    ('Agriculture',                       1, 9),
    ('Further Mathematics',               1, 10),
    ('Economics',                         1, 11),
    ('Government',                        2, 6),   -- Arts
    ('Christian Religious Studies',       2, 7),
    ('Islamic Studies',                   2, 8),
    ('Literature in English',             2, 9),
    ('Economics',                         2, 10),
    ('Biology',                           2, 11),
    ('Accounting',                        3, 6),   -- Commercial
    ('Commerce',                          3, 7),
    ('Marketing',                         3, 8),
    ('Economics',                         3, 9),
    ('Biology',                           3, 10)
  ) AS v(sub_name, dept, ord) ON TRUE
  JOIN app.subjects s ON s.name = v.sub_name
 WHERE c.name IN ('SS 1', 'SS 2', 'SS 3')
ON CONFLICT (class_id, subject_id, COALESCE(department_id, 0)) DO UPDATE SET ord = EXCLUDED.ord;
