'use strict';

/**
 * Auto-generated report-card comments.
 *
 * Both remarks — the class-teacher comment and the principal comment — are
 * generated from the student's term results. Nobody types them. They are
 * written/refreshed whenever scores are saved, topped up when the comments
 * page is opened, and finalised (overwritten) when the principal approves
 * the results. Once a result is approved/published the comments are locked.
 *
 * Text choice is deterministic: the average mark picks the band, the student
 * id picks the variant (`id % 3`), so re-generating never churns a comment.
 */

/** @type {Array<{floor:number, teacher:string[], principal:string[]}>} */
const BANDS = [
  {
    floor: 80,
    // teacher variants for id%3 = 0, 1, 2
    teacher: [
      'An excellent performance! Keep it up.',
      'Brilliant work this term. Keep the flag flying!',
      'Outstanding result. Keep it up!',
    ],
    principal: [
      'An excellent result! Keep it up.',
      'Brilliant work. Keep the flag flying!',
      'Outstanding result. The school is proud of you.',
    ],
  },
  {
    floor: 70,
    teacher: [
      'A very good performance. Keep it up.',
      'Very good work this term. Aim even higher next term.',
      'A strong performance. Well done!',
    ],
    principal: [
      'A very good result. Keep it up.',
      'Very good work. Aim even higher.',
      'A strong result. Well done!',
    ],
  },
  {
    floor: 60,
    teacher: [
      'Good performance. You can do even better.',
      'Good work this term. Keep striving for excellence.',
      'A good effort. Aim higher next term.',
    ],
    principal: [
      'Good result. You can do even better.',
      'Good work. Keep striving for excellence.',
      'A creditable result. Aim higher next term.',
    ],
  },
  {
    floor: 50,
    teacher: [
      'A fair performance. Put in more effort.',
      'Fair work this term. You can do better.',
      'A fair effort. More hard work will bring better results.',
    ],
    principal: [
      'A fair result. Put in more effort.',
      'Fair work. You can do better.',
      'More hard work will bring better results.',
    ],
  },
  {
    floor: 40,
    teacher: [
      'A fair effort. More hard work is needed.',
      'You are trying. Put in more effort next term.',
      'An average performance. You can do better with more dedication.',
    ],
    principal: [
      'A poor result. More hard work is needed.',
      'You are trying, but you must work harder.',
      'An average result. You can do better with more dedication.',
    ],
  },
  {
    floor: 0,
    teacher: [
      'A fair effort. Serious hard work is needed to improve.',
      'You can do better. Put in more effort next term.',
      'More dedication is needed. I believe you can improve.',
    ],
    principal: [
      'A weak result. Serious effort is needed to improve.',
      'You can do much better. Work hard next term.',
      'More dedication is needed. Take your studies seriously.',
    ],
  },
];

const ZERO_TEXTS = {
  teacher: 'Keep working hard. We expect good results from you.',
  principal: 'We expect to see your results next term. Work hard.',
};

const pick = (variants, seed) => variants[Math.abs(seed) % variants.length];

function bandText(studentId, avg, which) {
  if (avg === 0) return ZERO_TEXTS[which];
  const band = BANDS.find((b) => avg >= b.floor) || BANDS[BANDS.length - 1];
  return pick(band[which], studentId);
}

/** Generate both remarks for a student from their average mark. */
function textsFor(studentId, avg, n = 0) {
  // A student with no marked subjects at all gets the "see you next term" line.
  if (n === 0) return { teacher: ZERO_TEXTS.teacher, principal: ZERO_TEXTS.principal };
  return {
    teacher: bandText(studentId, avg, 'teacher'),
    principal: bandText(studentId, avg, 'principal'),
  };
}

/**
 * Make sure every given student has both auto-comments for `termId`.
 *
 * Fills only missing comments by default; `overwrite: true` regenerates all
 * of them (used when scores change or the principal approves). Rows whose
 * result is already approved or published are left alone — they are locked.
 *
 * @param {(text: string, params?: any[]) => Promise<any>} qr db query runner
 * @param {number[]} studentIds
 * @param {number} termId
 * @param {{overwrite?: boolean}} [opts]
 */
async function ensureComments(qr, studentIds, termId, opts = {}) {
  const ids = [...new Set(studentIds.map(Number).filter(Boolean))];
  if (!ids.length) return;
  const { rows: avgs } = await qr(
    `SELECT st.id AS student_id,
            COALESCE((
              SELECT AVG(COALESCE(sc.ca1,0)+COALESCE(sc.ca2,0)+COALESCE(sc.exam,0))
                FROM app.scores sc
               WHERE sc.student_id = st.id AND sc.term_id = $2
                 AND (sc.ca1 IS NOT NULL OR sc.ca2 IS NOT NULL OR sc.exam IS NOT NULL)
            ), 0) AS avg,
            COALESCE((
              SELECT COUNT(*)
                FROM app.scores sc
               WHERE sc.student_id = st.id AND sc.term_id = $2
                 AND (sc.ca1 IS NOT NULL OR sc.ca2 IS NOT NULL OR sc.exam IS NOT NULL)
            ), 0) AS n
       FROM app.students st
      WHERE st.id = ANY($1)`,
    [ids, termId]
  );
  for (const row of avgs) {
    const { teacher, principal } = textsFor(row.student_id, Number(row.avg), Number(row.n));
    await qr(
      `INSERT INTO app.result_approvals (student_id, term_id, teacher_comment, principal_comment, updated_at)
       VALUES ($1,$2,$3,$4, now())
       ON CONFLICT (student_id, term_id) DO UPDATE SET
         teacher_comment   = CASE WHEN $5 THEN EXCLUDED.teacher_comment
                                  ELSE COALESCE(app.result_approvals.teacher_comment, EXCLUDED.teacher_comment) END,
         principal_comment = CASE WHEN $5 THEN EXCLUDED.principal_comment
                                  ELSE COALESCE(app.result_approvals.principal_comment, EXCLUDED.principal_comment) END,
         updated_at = now()
       WHERE app.result_approvals.status IS NULL
          OR app.result_approvals.status NOT IN ('approved', 'published')`,
      [row.student_id, termId, teacher, principal, !!opts.overwrite]
    );
  }
}

/** Ensure auto-comments for every active student of a class/arm. */
async function ensureClassComments(qr, classId, armId, termId, opts = {}) {
  const { rows } = await qr(
    `SELECT id FROM app.students WHERE class_id = $1 AND arm_id = $2 AND status = 'active'`,
    [classId, armId]
  );
  await ensureComments(qr, rows.map((r) => r.id), termId, opts);
}

module.exports = { textsFor, ensureComments, ensureClassComments };
