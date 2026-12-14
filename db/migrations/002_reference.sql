-- ============================================================================
-- Migration 002 — reference data (not demo data)
-- Classes, arms, the subject catalogue, grading scale, assessment items,
-- default settings, and the first academic session. Idempotent.
-- ============================================================================

-- ------------------------------------------------------------------ classes --
INSERT INTO app.classes (name, section, ord) VALUES
  ('Basic 1', 'primary', 1), ('Basic 2', 'primary', 2), ('Basic 3', 'primary', 3),
  ('Basic 4', 'primary', 4), ('Basic 5', 'primary', 5), ('Basic 6', 'primary', 6),
  ('JSS 1', 'junior', 7), ('JSS 2', 'junior', 8), ('JSS 3', 'junior', 9),
  ('SS 1', 'senior', 10), ('SS 2', 'senior', 11), ('SS 3', 'senior', 12)
ON CONFLICT (name) DO NOTHING;

-- arm A for every class so registration can start immediately;
-- B and C are added by the administrator where a class has them
INSERT INTO app.arms (class_id, name)
SELECT c.id, 'A' FROM app.classes c
ON CONFLICT (class_id, name) DO NOTHING;

-- ----------------------------------------------------------------- subjects --
INSERT INTO app.subjects (name, code, ord) VALUES
  ('English Language', 'ENG', 1), ('Mathematics', 'MTH', 2),
  ('Basic Science', 'BSC', 3), ('Basic Technology', 'BTY', 4),
  ('Social Studies', 'SOS', 5), ('Civic Education', 'CIV', 6),
  ('Computer Studies', 'CMP', 7), ('Agricultural Science', 'AGR', 8),
  ('Physical and Health Education', 'PHE', 9),
  ('Christian Religious Studies', 'CRS', 10),
  ('Islamic Religious Studies', 'IRS', 11),
  ('Business Studies', 'BUS', 12), ('Economics', 'ECO', 13),
  ('Government', 'GOV', 14), ('Biology', 'BIO', 15),
  ('Chemistry', 'CHM', 16), ('Physics', 'PHY', 17),
  ('Literature in English', 'LIT', 18), ('Geography', 'GEO', 19),
  ('Financial Accounting', 'ACC', 20), ('Further Mathematics', 'FMT', 21)
ON CONFLICT (name) DO NOTHING;

-- which subjects are taken at which class level
WITH m(cls, subj) AS (VALUES
  -- Primary (Basic 1–3)
  ('Basic 1','English Language'),('Basic 1','Mathematics'),('Basic 1','Basic Science'),
  ('Basic 1','Basic Technology'),('Basic 1','Social Studies'),('Basic 1','Civic Education'),
  ('Basic 1','Computer Studies'),('Basic 1','Agricultural Science'),
  ('Basic 1','Physical and Health Education'),('Basic 1','Christian Religious Studies'),
  ('Basic 1','Islamic Religious Studies'),
  ('Basic 2','English Language'),('Basic 2','Mathematics'),('Basic 2','Basic Science'),
  ('Basic 2','Basic Technology'),('Basic 2','Social Studies'),('Basic 2','Civic Education'),
  ('Basic 2','Computer Studies'),('Basic 2','Agricultural Science'),
  ('Basic 2','Physical and Health Education'),('Basic 2','Christian Religious Studies'),
  ('Basic 2','Islamic Religious Studies'),
  ('Basic 3','English Language'),('Basic 3','Mathematics'),('Basic 3','Basic Science'),
  ('Basic 3','Basic Technology'),('Basic 3','Social Studies'),('Basic 3','Civic Education'),
  ('Basic 3','Computer Studies'),('Basic 3','Agricultural Science'),
  ('Basic 3','Physical and Health Education'),('Basic 3','Christian Religious Studies'),
  ('Basic 3','Islamic Religious Studies'),
  -- Primary upper (Basic 4–6): Business Studies joins
  ('Basic 4','English Language'),('Basic 4','Mathematics'),('Basic 4','Basic Science'),
  ('Basic 4','Basic Technology'),('Basic 4','Social Studies'),('Basic 4','Civic Education'),
  ('Basic 4','Computer Studies'),('Basic 4','Agricultural Science'),
  ('Basic 4','Physical and Health Education'),('Basic 4','Christian Religious Studies'),
  ('Basic 4','Islamic Religious Studies'),('Basic 4','Business Studies'),
  ('Basic 5','English Language'),('Basic 5','Mathematics'),('Basic 5','Basic Science'),
  ('Basic 5','Basic Technology'),('Basic 5','Social Studies'),('Basic 5','Civic Education'),
  ('Basic 5','Computer Studies'),('Basic 5','Agricultural Science'),
  ('Basic 5','Physical and Health Education'),('Basic 5','Christian Religious Studies'),
  ('Basic 5','Islamic Religious Studies'),('Basic 5','Business Studies'),
  ('Basic 6','English Language'),('Basic 6','Mathematics'),('Basic 6','Basic Science'),
  ('Basic 6','Basic Technology'),('Basic 6','Social Studies'),('Basic 6','Civic Education'),
  ('Basic 6','Computer Studies'),('Basic 6','Agricultural Science'),
  ('Basic 6','Physical and Health Education'),('Basic 6','Christian Religious Studies'),
  ('Basic 6','Islamic Religious Studies'),('Basic 6','Business Studies'),
  -- Junior secondary
  ('JSS 1','English Language'),('JSS 1','Mathematics'),('JSS 1','Basic Science'),
  ('JSS 1','Basic Technology'),('JSS 1','Social Studies'),('JSS 1','Civic Education'),
  ('JSS 1','Computer Studies'),('JSS 1','Agricultural Science'),
  ('JSS 1','Physical and Health Education'),('JSS 1','Christian Religious Studies'),
  ('JSS 1','Islamic Religious Studies'),('JSS 1','Business Studies'),
  ('JSS 2','English Language'),('JSS 2','Mathematics'),('JSS 2','Basic Science'),
  ('JSS 2','Basic Technology'),('JSS 2','Social Studies'),('JSS 2','Civic Education'),
  ('JSS 2','Computer Studies'),('JSS 2','Agricultural Science'),
  ('JSS 2','Physical and Health Education'),('JSS 2','Christian Religious Studies'),
  ('JSS 2','Islamic Religious Studies'),('JSS 2','Business Studies'),
  ('JSS 3','English Language'),('JSS 3','Mathematics'),('JSS 3','Basic Science'),
  ('JSS 3','Basic Technology'),('JSS 3','Social Studies'),('JSS 3','Civic Education'),
  ('JSS 3','Computer Studies'),('JSS 3','Agricultural Science'),
  ('JSS 3','Physical and Health Education'),('JSS 3','Christian Religious Studies'),
  ('JSS 3','Islamic Religious Studies'),('JSS 3','Business Studies'),
  -- Senior secondary
  ('SS 1','English Language'),('SS 1','Mathematics'),('SS 1','Civic Education'),
  ('SS 1','Biology'),('SS 1','Chemistry'),('SS 1','Physics'),
  ('SS 1','Agricultural Science'),('SS 1','Economics'),('SS 1','Government'),
  ('SS 1','Literature in English'),('SS 1','Geography'),('SS 1','Financial Accounting'),
  ('SS 1','Further Mathematics'),('SS 1','Computer Studies'),
  ('SS 1','Christian Religious Studies'),('SS 1','Islamic Religious Studies'),
  ('SS 2','English Language'),('SS 2','Mathematics'),('SS 2','Civic Education'),
  ('SS 2','Biology'),('SS 2','Chemistry'),('SS 2','Physics'),
  ('SS 2','Agricultural Science'),('SS 2','Economics'),('SS 2','Government'),
  ('SS 2','Literature in English'),('SS 2','Geography'),('SS 2','Financial Accounting'),
  ('SS 2','Further Mathematics'),('SS 2','Computer Studies'),
  ('SS 2','Christian Religious Studies'),('SS 2','Islamic Religious Studies'),
  ('SS 3','English Language'),('SS 3','Mathematics'),('SS 3','Civic Education'),
  ('SS 3','Biology'),('SS 3','Chemistry'),('SS 3','Physics'),
  ('SS 3','Agricultural Science'),('SS 3','Economics'),('SS 3','Government'),
  ('SS 3','Literature in English'),('SS 3','Geography'),('SS 3','Financial Accounting'),
  ('SS 3','Further Mathematics'),('SS 3','Computer Studies'),
  ('SS 3','Christian Religious Studies'),('SS 3','Islamic Religious Studies')
)
INSERT INTO app.class_subjects (class_id, subject_id)
SELECT c.id, s.id FROM m
JOIN app.classes c ON c.name = m.cls
JOIN app.subjects s ON s.name = m.subj
ON CONFLICT DO NOTHING;

-- ----------------------------------------------------------------- grading ---
INSERT INTO app.grading_scales (name, is_default) VALUES ('Standard (WAEC-style)', TRUE)
ON CONFLICT (name) DO NOTHING;

INSERT INTO app.grade_bands (scale_id, min_mark, max_mark, grade, remark)
SELECT g.id, v.min_mark, v.max_mark, v.grade, v.remark
FROM app.grading_scales g,
(VALUES
  (80, 100, 'A', 'Excellent'),
  (70, 79, 'B', 'Very Good'),
  (60, 69, 'C', 'Good'),
  (50, 59, 'D', 'Pass'),
  (40, 49, 'E', 'Fair'),
  (0, 39, 'F', 'Fail')
) AS v(min_mark, max_mark, grade, remark)
WHERE g.name = 'Standard (WAEC-style)'
  AND NOT EXISTS (SELECT 1 FROM app.grade_bands b WHERE b.scale_id = g.id);

-- --------------------------------------------------- assessment rating items --
INSERT INTO app.rating_items (domain, item, ord) VALUES
  ('affective', 'Punctuality', 1), ('affective', 'Neatness', 2),
  ('affective', 'Attentiveness', 3), ('affective', 'Honesty', 4),
  ('affective', 'Cooperation', 5), ('affective', 'Self-control', 6),
  ('affective', 'Responsibility', 7),
  ('psychomotor', 'Handwriting', 1), ('psychomotor', 'Sports', 2),
  ('psychomotor', 'Drawing', 3), ('psychomotor', 'Practical skills', 4),
  ('psychomotor', 'Verbal fluency', 5), ('psychomotor', 'Creativity', 6)
ON CONFLICT (domain, item) DO NOTHING;

-- ---------------------------------------------------------------- settings ---
INSERT INTO app.settings (key, value) VALUES
  ('school', '{
     "name": "ACQUIRED EDUCATIONAL CONSULT",
     "motto": "BUILDING NEW GENERATION",
     "address": "Lagos, Nigeria",
     "phone": "0803 000 0000",
     "email": "info@acquirededucationalconsult.com"
   }'::jsonb),
  ('assessment', '{"ca1": 20, "ca2": 20, "exam": 60}'::jsonb),
  ('rating_scale', '{"max": 5, "labels": {"1": "Poor", "2": "Fair", "3": "Good", "4": "Very Good", "5": "Excellent"}}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------- first session & terms --
INSERT INTO app.sessions (name, starts_on, ends_on, is_current)
VALUES ('2026/2027', '2026-09-14', '2027-07-16', TRUE)
ON CONFLICT (name) DO NOTHING;

WITH s AS (SELECT id FROM app.sessions WHERE name = '2026/2027')
INSERT INTO app.terms (session_id, number, opens_on, closes_on, next_resumption_on, is_current)
SELECT s.id, v.n, v.o::date, v.c::date, v.r::date, v.n = 1
FROM s, (VALUES
  (1, '2026-09-14', '2026-12-18', '2027-01-11'),
  (2, '2027-01-11', '2027-04-02', '2027-04-26'),
  (3, '2027-04-26', '2027-07-16', '2027-09-13')
) AS v(n, o, c, r)
ON CONFLICT (session_id, number) DO NOTHING;
