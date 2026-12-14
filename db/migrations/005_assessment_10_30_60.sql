-- ============================================================================
-- Migration 005 — assessment breakdown: CA1 10 · CA2 30 · Exam 60
--
-- The school's grading split is 10 + 30 + 60 (still out of 100), replacing
-- the original 20/20/60.
--
-- Two things move together:
--   1. the `assessment` setting, which every validation, score sheet and
--      report card reads; and
--   2. the demo scores generated under the old maxima. 755 demo rows have a
--      CA1 above the new maximum of 10 and would be rejected by the
--      score-entry validation the moment anyone edited them. They are
--      rescaled proportionally to the new maxima (CA1 ÷ 2, CA2 × 1.5) so the
--      demo school stays internally consistent under the new breakdown.
--
-- Only `is_demo` students are touched — a real school that already has real
-- scores applies this migration precisely once and its real scores are left
-- untouched, because old real scores were entered against the old maxima.
-- Like every migration here it runs once (recorded in app._migrations).
-- ============================================================================

UPDATE app.settings
   SET value = '{"ca1": 10, "ca2": 30, "exam": 60}'::jsonb,
       updated_at = now()
 WHERE key = 'assessment';

UPDATE app.scores sc
   SET ca1 = round(sc.ca1 / 2.0, 2),
       ca2 = round(sc.ca2 * 1.5, 2)
  FROM app.students st
 WHERE st.id = sc.student_id
   AND st.is_demo;
