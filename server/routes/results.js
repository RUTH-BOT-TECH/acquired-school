'use strict';

const express = require('express');
const { many, one, q, tx } = require('../db');
const { requireAuth, requireRole, audit } = require('../lib/auth');
const { buildReportCard, buildBroadsheet, classAnalytics } = require('../lib/results');
const { ensureComments, ensureClassComments } = require('../lib/comments');

const router = express.Router();
router.use(requireAuth, requireRole('super_admin', 'principal', 'teacher'));

const isAdmin = (u) => u.role === 'super_admin' || u.role === 'principal';

/* ------------------------------------------------ results status per arm */

router.get('/classes/status', async (req, res) => {
  try {
    const termId = parseInt(req.query.term_id, 10);
    if (!termId) return res.status(400).json({ ok: false, error: 'term_id is required' });
    const rows = await many(
      `SELECT c.id AS class_id, c.name AS class_name, a.id AS arm_id, a.name AS arm_name,
              count(st.id)::int AS students,
              count(ra.id) FILTER (WHERE ra.status = 'submitted')::int AS submitted,
              count(ra.id) FILTER (WHERE ra.status = 'returned')::int AS returned,
              count(ra.id) FILTER (WHERE ra.status = 'approved')::int AS approved,
              count(ra.id) FILTER (WHERE ra.status = 'published')::int AS published
         FROM app.classes c
         JOIN app.arms a ON a.class_id = c.id
         LEFT JOIN app.students st ON st.class_id = c.id AND st.arm_id = a.id AND st.status = 'active'
         LEFT JOIN app.result_approvals ra ON ra.student_id = st.id AND ra.term_id = $1
        GROUP BY c.ord, c.id, c.name, a.id, a.name
        ORDER BY c.ord, a.name`,
      [termId]
    );
    res.json({ ok: true, rows });
  } catch (err) {
    console.error('classes status:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load result status' });
  }
});

/* ------------------------------------------------------ per-student state */

router.get('/term-status', async (req, res) => {
  try {
    const classId = parseInt(req.query.class_id, 10);
    const armId = parseInt(req.query.arm_id, 10);
    const termId = parseInt(req.query.term_id, 10);
    if (!classId || !armId || !termId) return res.status(400).json({ ok: false, error: 'class, arm and term are required' });
    const rows = await many(
      `SELECT st.id AS student_id, st.admission_no, st.full_name,
              ra.status, ra.teacher_comment, ra.principal_comment, ra.return_reason,
              ra.submitted_at, ra.reviewed_at, ra.published_at,
              (SELECT count(*)::int FROM app.scores sc WHERE sc.student_id = st.id AND sc.term_id = $3) AS scores_entered,
              (SELECT count(*)::int FROM app.scores sc WHERE sc.student_id = st.id AND sc.term_id = $3 AND sc.submitted) AS scores_submitted
         FROM app.students st
         LEFT JOIN app.result_approvals ra ON ra.student_id = st.id AND ra.term_id = $3
        WHERE st.class_id = $1 AND st.arm_id = $2 AND st.status = 'active'
        ORDER BY st.full_name`,
      [classId, armId, termId]
    );
    res.json({ ok: true, students: rows });
  } catch (err) {
    console.error('term status:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load the results list' });
  }
});

/* --------------------------------------------------- submit for approval */

router.post('/submit', async (req, res) => {
  try {
    const { class_id, arm_id, term_id } = req.body || {};
    const classId = parseInt(class_id, 10), armId = parseInt(arm_id, 10), termId = parseInt(term_id, 10);
    if (!classId || !armId || !termId) return res.status(400).json({ ok: false, error: 'class, arm and term are required' });
    const term = await one('SELECT id, session_id FROM app.terms WHERE id = $1', [termId]);
    if (!term) return res.status(404).json({ ok: false, error: 'Term not found' });
    if (!isAdmin(req.user)) {
      const ft = await one(
        'SELECT 1 FROM app.form_teachers WHERE teacher_id = $1 AND class_id = $2 AND arm_id = $3 AND session_id = $4',
        [req.user.id, classId, armId, term.session_id]
      );
      if (!ft) return res.status(403).json({ ok: false, error: 'Only the form teacher or an administrator can submit the whole class' });
    }
    const students = await many("SELECT id FROM app.students WHERE class_id = $1 AND arm_id = $2 AND status = 'active'", [classId, armId]);
    const locked = await one(
      `SELECT 1 FROM app.result_approvals ra JOIN app.students st ON st.id = ra.student_id
        WHERE ra.term_id = $1 AND st.class_id = $2 AND st.arm_id = $3 AND ra.status IN ('approved','published') LIMIT 1`,
      [termId, classId, armId]
    );
    if (locked) return res.status(423).json({ ok: false, error: 'This class has already been approved or published' });
    let n = 0;
    await tx(async (client) => {
      for (const s of students) {
        const r = await client.query(
          `INSERT INTO app.result_approvals (student_id, term_id, status, submitted_by, submitted_at, updated_at)
           VALUES ($1,$2,'submitted',$3, now(), now())
           ON CONFLICT (student_id, term_id)
           DO UPDATE SET status = 'submitted', submitted_by = $3, submitted_at = now(),
                         return_reason = NULL, updated_at = now()
             WHERE app.result_approvals.status IN ('draft','returned')`,
          [s.id, termId, req.user.id]
        );
        n += r.rowCount;
      }
    });
    audit(req, 'results_submitted', 'class_arm', `${classId}:${armId}`, { term_id: termId, count: n });
    res.json({ ok: true, submitted: n });
  } catch (err) {
    console.error('submit:', err.message);
    res.status(500).json({ ok: false, error: 'Could not submit the results' });
  }
});

/* --------------------------------------------------- principal: approve */

router.post('/approve', requireRole('super_admin', 'principal'), async (req, res) => {
  try {
    const { class_id, arm_id, term_id } = req.body || {};
    const classId = parseInt(class_id, 10), armId = parseInt(arm_id, 10), termId = parseInt(term_id, 10);
    if (!classId || !armId || !termId) return res.status(400).json({ ok: false, error: 'class, arm and term are required' });
    // Finalise the auto-generated remarks before the lock goes on. Both the
    // class-teacher and the principal comment come from the results — the
    // approve step no longer takes a hand-written principal comment.
    await ensureClassComments(q, classId, armId, termId, { overwrite: true }).catch((err) => {
      console.warn('comment autogen skipped:', err.message);
    });
    const r = await q(
      `UPDATE app.result_approvals ra SET status = 'approved', reviewed_by = $1, reviewed_at = now(), updated_at = now()
        FROM app.students st
       WHERE st.id = ra.student_id AND st.class_id = $2 AND st.arm_id = $3 AND ra.term_id = $4
         AND ra.status IN ('submitted', 'returned')`,
      [req.user.id, classId, armId, termId]
    );
    audit(req, 'results_approved', 'class_arm', `${classId}:${armId}`, { term_id: termId, count: r.rowCount });
    res.json({ ok: true, approved: r.rowCount });
  } catch (err) {
    console.error('approve:', err.message);
    res.status(500).json({ ok: false, error: 'Could not approve the results' });
  }
});

router.post('/return', requireRole('super_admin', 'principal'), async (req, res) => {
  try {
    const { class_id, arm_id, term_id, reason } = req.body || {};
    const classId = parseInt(class_id, 10), armId = parseInt(arm_id, 10), termId = parseInt(term_id, 10);
    if (!classId || !armId || !termId) return res.status(400).json({ ok: false, error: 'class, arm and term are required' });
    const r = await q(
      `UPDATE app.result_approvals ra SET status = 'returned', reviewed_by = $1, reviewed_at = now(),
              return_reason = COALESCE($2, 'Returned for correction'), updated_at = now()
        FROM app.students st
       WHERE st.id = ra.student_id AND st.class_id = $3 AND st.arm_id = $4 AND ra.term_id = $5
         AND ra.status = 'submitted'`,
      [req.user.id, reason ?? null, classId, armId, termId]
    );
    audit(req, 'results_returned', 'class_arm', `${classId}:${armId}`, { term_id: termId, count: r.rowCount, reason });
    res.json({ ok: true, returned: r.rowCount });
  } catch (err) {
    console.error('return:', err.message);
    res.status(500).json({ ok: false, error: 'Could not return the results' });
  }
});

/* ------------------------------------------------- publish (super admin) */

router.post('/publish', requireRole('super_admin'), async (req, res) => {
  try {
    const { class_id, arm_id, term_id } = req.body || {};
    const classId = parseInt(class_id, 10), armId = parseInt(arm_id, 10), termId = parseInt(term_id, 10);
    if (!classId || !armId || !termId) return res.status(400).json({ ok: false, error: 'class, arm and term are required' });
    const r = await q(
      `UPDATE app.result_approvals ra SET status = 'published', published_by = $1, published_at = now(), updated_at = now()
        FROM app.students st
       WHERE st.id = ra.student_id AND st.class_id = $2 AND st.arm_id = $3 AND ra.term_id = $4
         AND ra.status = 'approved'`,
      [req.user.id, classId, armId, termId]
    );
    if (!r.rowCount) return res.status(400).json({ ok: false, error: 'Nothing to publish — results must be approved first' });
    audit(req, 'results_published', 'class_arm', `${classId}:${armId}`, { term_id: termId, count: r.rowCount });
    res.json({ ok: true, published: r.rowCount });
  } catch (err) {
    console.error('publish:', err.message);
    res.status(500).json({ ok: false, error: 'Could not publish the results' });
  }
});

/* --------------------------------------- authorised correction (audited) */

router.post('/reopen', requireRole('super_admin'), async (req, res) => {
  try {
    const { class_id, arm_id, term_id, reason } = req.body || {};
    const classId = parseInt(class_id, 10), armId = parseInt(arm_id, 10), termId = parseInt(term_id, 10);
    if (!classId || !armId || !termId) return res.status(400).json({ ok: false, error: 'class, arm and term are required' });
    if (!reason || String(reason).trim().length < 5) {
      return res.status(400).json({ ok: false, error: 'Say why the results are being reopened — it goes in the audit log' });
    }
    await tx(async (client) => {
      await client.query(
        `UPDATE app.result_approvals ra SET status = 'returned', return_reason = $1, reviewed_by = $2, reviewed_at = now(), updated_at = now()
          FROM app.students st
         WHERE st.id = ra.student_id AND st.class_id = $3 AND st.arm_id = $4 AND ra.term_id = $5
           AND ra.status IN ('published','approved')`,
        [String(reason).trim(), req.user.id, classId, armId, termId]
      );
      await client.query(
        `UPDATE app.scores sc SET submitted = FALSE
          FROM app.students st
         WHERE st.id = sc.student_id AND st.class_id = $1 AND st.arm_id = $2 AND sc.term_id = $3`,
        [classId, armId, termId]
      );
    });
    audit(req, 'results_reopened', 'class_arm', `${classId}:${armId}`, { term_id: termId, reason: String(reason).trim() }, String(reason).trim());
    res.json({ ok: true });
  } catch (err) {
    console.error('reopen:', err.message);
    res.status(500).json({ ok: false, error: 'Could not reopen the results' });
  }
});

/* ----------------------------------------------------------- broadsheet */

router.get('/broadsheet', async (req, res) => {
  try {
    const classId = parseInt(req.query.class_id, 10);
    const armId = parseInt(req.query.arm_id, 10);
    const termId = parseInt(req.query.term_id, 10);
    if (!classId || !armId || !termId) return res.status(400).json({ ok: false, error: 'class, arm and term are required' });
    const term = await one(
      `SELECT t.id, t.number, s.name AS session_name FROM app.terms t JOIN app.sessions s ON s.id = t.session_id WHERE t.id = $1`,
      [termId]
    );
    if (!term) return res.status(404).json({ ok: false, error: 'Term not found' });
    const cls = await one('SELECT c.name AS class_name, a.name AS arm_name FROM app.classes c JOIN app.arms a ON a.class_id=c.id AND a.id=$2 WHERE c.id=$1', [classId, armId]);
    const sheet = await buildBroadsheet(classId, armId, termId);
    res.json({ ok: true, ...sheet, term, class_name: cls ? cls.class_name : '', arm: cls ? cls.arm_name : '' });
  } catch (err) {
    console.error('broadsheet:', err.message);
    res.status(500).json({ ok: false, error: 'Could not build the broadsheet' });
  }
});

/* ------------------------------------------------------- report card data */

router.get('/report-card/:studentId', async (req, res) => {
  try {
    const studentId = parseInt(req.params.studentId, 10);
    const termId = parseInt(req.query.term_id, 10);
    if (!studentId || !termId) return res.status(400).json({ ok: false, error: 'student and term are required' });
    // Make sure the auto-generated remarks exist before the card is built.
    await ensureComments(q, [studentId], termId).catch((err) => {
      console.warn('comment autogen skipped:', err.message);
    });
    const card = await buildReportCard(studentId, termId);
    if (!card) return res.status(404).json({ ok: false, error: 'Student not found for this term' });
    res.json({ ok: true, card });
  } catch (err) {
    console.error('report card:', err.message);
    res.status(500).json({ ok: false, error: 'Could not build the report card' });
  }
});

/* --------------------------------------------------------------- analytics */

router.get('/analytics', requireRole('super_admin', 'principal'), async (req, res) => {
  try {
    const termId = parseInt(req.query.term_id, 10);
    if (!termId) return res.status(400).json({ ok: false, error: 'term_id is required' });
    const term = await one(
      `SELECT t.id, t.number, s.name AS session_name FROM app.terms t JOIN app.sessions s ON s.id = t.session_id WHERE t.id = $1`,
      [termId]
    );
    if (!term) return res.status(404).json({ ok: false, error: 'Term not found' });

    const classes = await classAnalytics(termId);

    // top students overall for the term (average across subjects)
    const top = await many(
      `SELECT st.id, st.full_name, st.admission_no, c.name AS class_name, a.name AS arm_name,
              round(avg(COALESCE(sc.ca1,0) + COALESCE(sc.ca2,0) + COALESCE(sc.exam,0))::numeric, 1) AS average
         FROM app.scores sc
         JOIN app.students st ON st.id = sc.student_id
         JOIN app.classes c ON c.id = st.class_id
         JOIN app.arms a ON a.id = st.arm_id
        WHERE sc.term_id = $1
        GROUP BY st.id, st.full_name, st.admission_no, c.name, a.name
        ORDER BY average DESC
        LIMIT 10`,
      [termId]
    );

    // subject performance across the school
    const subjects = await many(
      `SELECT s.name AS subject, round(avg(COALESCE(sc.ca1,0) + COALESCE(sc.ca2,0) + COALESCE(sc.exam,0))::numeric, 1) AS average,
              count(*)::int AS entries
         FROM app.scores sc JOIN app.subjects s ON s.id = sc.subject_id
        WHERE sc.term_id = $1
        GROUP BY s.name ORDER BY average DESC`,
      [termId]
    );

    // students needing support: below 40 average
    const support = await many(
      `SELECT st.id, st.full_name, st.admission_no, c.name AS class_name, a.name AS arm_name,
              round(avg(COALESCE(sc.ca1,0) + COALESCE(sc.ca2,0) + COALESCE(sc.exam,0))::numeric, 1) AS average
         FROM app.scores sc
         JOIN app.students st ON st.id = sc.student_id
         JOIN app.classes c ON c.id = st.class_id
         JOIN app.arms a ON a.id = st.arm_id
        WHERE sc.term_id = $1
        GROUP BY st.id, st.full_name, st.admission_no, c.name, a.name
       HAVING avg(COALESCE(sc.ca1,0) + COALESCE(sc.ca2,0) + COALESCE(sc.exam,0)) < 40
        ORDER BY average ASC LIMIT 20`,
      [termId]
    );

    const overall = await one(
      `SELECT round(avg(COALESCE(ca1,0) + COALESCE(ca2,0) + COALESCE(exam,0))::numeric, 1) AS average,
              count(DISTINCT student_id)::int AS students,
              count(*)::int AS entries
         FROM app.scores WHERE term_id = $1`,
      [termId]
    );

    const attendance = await one(
      `SELECT count(*) FILTER (WHERE status = 'present')::int AS present,
              count(*) FILTER (WHERE status = 'absent')::int AS absent,
              count(*) FILTER (WHERE status = 'late')::int AS late,
              count(*) FILTER (WHERE status = 'excused')::int AS excused,
              count(*)::int AS total
         FROM app.attendance WHERE term_id = $1`,
      [termId]
    );

    res.json({ ok: true, term, classes, top, subjects, support, overall, attendance });
  } catch (err) {
    console.error('analytics:', err.message);
    res.status(500).json({ ok: false, error: 'Could not compute analytics' });
  }
});

module.exports = router;
