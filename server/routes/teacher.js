'use strict';

const express = require('express');
const { many, one, q, tx } = require('../db');
const { requireAuth, requireRole, audit } = require('../lib/auth');
const { totalScore, gradeFor, validateComponent, attendanceSummary } = require('../lib/academics');
const { getDefaultBands, getSettings } = require('../lib/results');
const { ensureComments, ensureClassComments } = require('../lib/comments');

const router = express.Router();
router.use(requireAuth, requireRole('super_admin', 'principal', 'teacher'));

const isAdmin = (u) => u.role === 'super_admin' || u.role === 'principal';

/** Which (class, arm) pairs is this user allowed to see for this term? */
async function scopeFor(user, termId) {
  const term = await one(
    `SELECT t.id, t.number, t.session_id, s.name AS session_name, t.next_resumption_on
       FROM app.terms t JOIN app.sessions s ON s.id = t.session_id WHERE t.id = $1`,
    [termId]
  );
  if (!term) return null;
  if (isAdmin(user)) {
    const rows = await many(
      `SELECT c.id AS class_id, c.name AS class_name, a.id AS arm_id, a.name AS arm_name
         FROM app.classes c JOIN app.arms a ON a.class_id = c.id ORDER BY c.ord, a.name`
    );
    return { term, pairs: rows.map((r) => ({ class_id: r.class_id, class_name: r.class_name, arm_id: r.arm_id, arm_name: r.arm_name })) };
  }
  // teacher: assignments (optionally whole-class) + form-teacher arms
  const rows = await many(
    `SELECT DISTINCT c.id AS class_id, c.name AS class_name, a.id AS arm_id, a.name AS arm_name
       FROM app.teacher_assignments ta
       JOIN app.classes c ON c.id = ta.class_id
       JOIN app.arms a ON a.class_id = ta.class_id AND (ta.arm_id IS NULL OR a.id = ta.arm_id)
      WHERE ta.teacher_id = $1 AND ta.session_id = $2 AND c.hidden = false
     UNION
     SELECT c.id, c.name, a.id, a.name
       FROM app.form_teachers ft
       JOIN app.classes c ON c.id = ft.class_id
       JOIN app.arms a ON a.id = ft.arm_id
      WHERE ft.teacher_id = $1 AND ft.session_id = $2 AND c.hidden = false
     ORDER BY 2, 4`,
    [user.id, term.session_id]
  );
  return { term, pairs: rows.map((r) => ({ class_id: r.class_id, class_name: r.class_name, arm_id: r.arm_id, arm_name: r.arm_name })) };
}

/** Does the user have any teaching/assessment right in this class+arm?
 *  Every teacher may choose any class and subject — the subject they save for
 *  is claimed into teacher_assignments (see POST /scores), so ownership shows
 *  on their dashboard without waiting for an admin to set it up first. */
async function canTeach(user, classId, armId, sessionId) {
  return true;
}

const isFormTeacher = async (user, classId, armId, sessionId) => {
  const ft = await one(
    'SELECT 1 FROM app.form_teachers WHERE teacher_id = $1 AND class_id = $2 AND arm_id = $3 AND session_id = $4',
    [user.id, classId, armId, sessionId]
  );
  return Boolean(ft) || isAdmin(user);
};

/* --------------------------------------------------------------- scope */

router.get('/scope', async (req, res) => {
  try {
    const termId = parseInt(req.query.term_id, 10);
    if (!termId) return res.status(400).json({ ok: false, error: 'term_id is required' });
    const scope = await scopeFor(req.user, termId);
    if (!scope) return res.status(404).json({ ok: false, error: 'Term not found' });
    // teacher subjects per class
    let subjects = null;
    if (!isAdmin(req.user)) {
      subjects = await many(
        `SELECT ta.class_id, ta.arm_id, ta.subject_id, s.name AS subject_name
           FROM app.teacher_assignments ta JOIN app.subjects s ON s.id = ta.subject_id
           JOIN app.classes c ON c.id = ta.class_id
          WHERE ta.teacher_id = $1 AND ta.session_id = $2 AND c.hidden = false`,
        [req.user.id, scope.term.session_id]
      );
    }
    res.json({ ok: true, term: scope.term, pairs: scope.pairs, assignments: subjects });
  } catch (err) {
    console.error('scope:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load your classes' });
  }
});

/* --------------------------------------------------------- score sheet */

/* ---------------------------------------------------------- student photo
   Teachers see the same passport photos as the admin pages. */
router.get('/students/:id/photo', async (req, res) => {
  try {
    const row = await one('SELECT photo, photo_mime FROM app.students WHERE id = $1', [req.params.id]);
    if (!row || !row.photo) return res.status(404).json({ ok: false, error: 'No photo' });
    res.setHeader('Content-Type', row.photo_mime || 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(row.photo);
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Failed to load photo' });
  }
});

/* Correct a student's name — e.g. one that came in cut off when the register
   was pasted (like "Adebokale Motunrayo Adebọ…"). Teachers do this themselves
   right from the score sheet. */
router.put('/students/:id/name', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const fullName = String((req.body && req.body.full_name) || '').trim();
    if (!fullName) return res.status(400).json({ ok: false, error: 'Full name is required' });
    if (fullName.length > 120) return res.status(400).json({ ok: false, error: 'Name is too long (max 120 characters)' });
    const upd = await q('UPDATE app.students SET full_name = $1 WHERE id = $2', [fullName, id]);
    if (!upd.rowCount) return res.status(404).json({ ok: false, error: 'Student not found' });
    audit(req, 'rename_student', 'student', id, { full_name: fullName });
    res.json({ ok: true, full_name: fullName });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Failed to update the name' });
  }
});

/* Set the student's SS department (Science / Arts / Commercial) — teachers do
   this themselves from the score sheet. null clears it. */
router.put('/students/:id/department', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const dept = req.body && req.body.department_id !== undefined ? req.body.department_id : null;
    if (dept !== null) {
      if (!Number.isInteger(dept)) return res.status(400).json({ ok: false, error: 'department_id must be a number or null' });
      const d = await one('SELECT id FROM app.departments WHERE id = $1', [dept]);
      if (!d) return res.status(400).json({ ok: false, error: 'Unknown department' });
    }
    const upd = await q('UPDATE app.students SET department_id = $1 WHERE id = $2', [dept, id]);
    if (!upd.rowCount) return res.status(404).json({ ok: false, error: 'Student not found' });
    audit(req, 'set_department', 'student', id, { department_id: dept });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Failed to save department' });
  }
});

router.get('/score-sheet', async (req, res) => {
  try {
    const classId = parseInt(req.query.class_id, 10);
    const armId = parseInt(req.query.arm_id, 10);
    const termId = parseInt(req.query.term_id, 10);
    const subjectId = parseInt(req.query.subject_id, 10);
    if (!classId || !armId || !termId || !subjectId) {
      return res.status(400).json({ ok: false, error: 'class, arm, term and subject are required' });
    }
    const term = await one('SELECT id, session_id, number FROM app.terms WHERE id = $1', [termId]);
    if (!term) return res.status(404).json({ ok: false, error: 'Term not found' });
    if (!(await canTeach(req.user, classId, armId, term.session_id))) {
      return res.status(403).json({ ok: false, error: 'This class is not yours' });
    }
    const settings = await getSettings();
    const assessment = settings.assessment || { ca1: 10, ca2: 30, exam: 60 };
    const bands = await getDefaultBands();
    const approval = await one('SELECT status FROM app.result_approvals WHERE term_id = $1 AND student_id IN (SELECT id FROM app.students WHERE class_id = $2 AND arm_id = $3) LIMIT 1', [termId, classId, armId]);
    const locked = approval && ['approved', 'published'].includes(approval.status);

    // department-scoped subject (SS Science/Arts/Commercial): only those
    // departments' students sit it — but anyone who already has scores stays,
    // and so does any student whose department is not set yet: otherwise an
    // SS sheet comes up empty (no names at all) and the teacher can never set
    // the department, because that dropdown lives inside each name row.
    // A subject can serve several departments (e.g. Economics in all three).
    const deptRows = await many('SELECT department_id FROM app.class_subjects WHERE class_id = $1 AND subject_id = $2', [classId, subjectId]);
    const deptIds = deptRows.map((r) => r.department_id).filter((x) => x != null);
    const hasCore = deptRows.some((r) => r.department_id == null);
    const students = await many(
      `SELECT st.id, st.admission_no, st.full_name, st.department_id, (st.photo IS NOT NULL) AS has_photo
         FROM app.students st
        WHERE st.class_id = $1 AND st.arm_id = $2
          AND (st.status = 'active' OR EXISTS (SELECT 1 FROM app.scores sc WHERE sc.student_id = st.id AND sc.term_id = $3 AND sc.subject_id = $4))
          AND ($5::boolean OR st.department_id IS NULL OR st.department_id = ANY($6::int[])
               OR EXISTS (SELECT 1 FROM app.scores sc2 WHERE sc2.student_id = st.id AND sc2.term_id = $3 AND sc2.subject_id = $4))
        ORDER BY st.full_name`,
      [classId, armId, termId, subjectId, hasCore || deptIds.length === 0, deptIds]
    );
    const scores = await many(
      `SELECT student_id, ca1, ca2, exam, submitted, updated_at FROM app.scores
        WHERE term_id = $1 AND subject_id = $2 AND student_id = ANY($3::int[])`,
      [termId, subjectId, students.map((s) => s.id)]
    );
    const byStudent = new Map(scores.map((s) => [s.student_id, s]));
    const rows = students.map((s) => {
      const sc = byStudent.get(s.id) || {};
      const total = totalScore(sc.ca1, sc.ca2, sc.exam);
      const g = gradeFor(total, bands);
      return {
        student_id: s.id, admission_no: s.admission_no, full_name: s.full_name, has_photo: s.has_photo,
        ca1: sc.ca1 ?? null, ca2: sc.ca2 ?? null, exam: sc.exam ?? null,
        total, grade: g.grade, remark: g.remark,
        submitted: Boolean(sc.submitted), updated_at: sc.updated_at || null,
      };
    });
    res.json({ ok: true, assessment, rows, locked: Boolean(locked), bands });
  } catch (err) {
    console.error('score sheet:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load the score sheet' });
  }
});

/* ---------------------------------------------------------- save scores */

router.post('/scores', async (req, res) => {
  try {
    const { class_id, arm_id, term_id, subject_id, entries, submit } = req.body || {};
    const classId = parseInt(class_id, 10), armId = parseInt(arm_id, 10), termId = parseInt(term_id, 10), subjectId = parseInt(subject_id, 10);
    if (!classId || !armId || !termId || !subjectId || !Array.isArray(entries)) {
      return res.status(400).json({ ok: false, error: 'class, arm, term, subject and entries are required' });
    }
    const term = await one('SELECT id, session_id FROM app.terms WHERE id = $1', [termId]);
    if (!term) return res.status(404).json({ ok: false, error: 'Term not found' });
    if (!(await canTeach(req.user, classId, armId, term.session_id))) {
      return res.status(403).json({ ok: false, error: 'This class is not yours' });
    }
    const settings = await getSettings();
    const max = settings.assessment || { ca1: 10, ca2: 30, exam: 60 };

    // approval gate: never change scores once the principal approved or results published
    const state = await one(
      `SELECT ra.status FROM app.result_approvals ra JOIN app.students st ON st.id = ra.student_id
        WHERE ra.term_id = $1 AND st.class_id = $2 AND st.arm_id = $3 LIMIT 1`,
      [termId, classId, armId]
    );
    if (state && ['approved', 'published'].includes(state.status)) {
      return res.status(423).json({ ok: false, error: 'These results are locked — ask the principal to reopen them' });
    }

    const studentIds = (await many('SELECT id FROM app.students WHERE class_id = $1 AND arm_id = $2', [classId, armId])).map((r) => r.id);
    const allowed = new Set(studentIds);

    const problems = [];
    const clean = [];
    for (const e of entries) {
      const sid = parseInt(e.student_id, 10);
      if (!allowed.has(sid)) { problems.push({ student_id: sid, error: 'not in this class' }); continue; }
      const errs = [
        validateComponent(e.ca1, max.ca1, 'First CA'),
        validateComponent(e.ca2, max.ca2, 'Second CA'),
        validateComponent(e.exam, max.exam, 'Exam'),
      ].filter(Boolean);
      if (errs.length) { problems.push({ student_id: sid, error: errs.join('; ') }); continue; }
      clean.push({
        student_id: sid,
        ca1: e.ca1 === '' || e.ca1 === null || e.ca1 === undefined ? null : Number(e.ca1),
        ca2: e.ca2 === '' || e.ca2 === null || e.ca2 === undefined ? null : Number(e.ca2),
        exam: e.exam === '' || e.exam === null || e.exam === undefined ? null : Number(e.exam),
      });
    }
    if (problems.length) {
      return res.status(422).json({ ok: false, error: 'Some scores are out of range', problems });
    }

    await tx(async (client) => {
      for (const row of clean) {
        const before = await client.query(
          'SELECT ca1, ca2, exam, submitted FROM app.scores WHERE student_id = $1 AND subject_id = $2 AND term_id = $3',
          [row.student_id, subjectId, termId]
        );
        const prev = before.rows[0] || null;
        await client.query(
          `INSERT INTO app.scores (student_id, subject_id, term_id, ca1, ca2, exam, entered_by, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7, now())
           ON CONFLICT (student_id, subject_id, term_id)
           DO UPDATE SET ca1 = EXCLUDED.ca1, ca2 = EXCLUDED.ca2, exam = EXCLUDED.exam,
                         entered_by = EXCLUDED.entered_by, updated_at = now()`,
          [row.student_id, subjectId, termId, row.ca1, row.ca2, row.exam, req.user.id]
        );
        const changed = !prev
          || Number(prev.ca1 ?? -1) !== Number(row.ca1 ?? -1)
          || Number(prev.ca2 ?? -1) !== Number(row.ca2 ?? -1)
          || Number(prev.exam ?? -1) !== Number(row.exam ?? -1);
        if (changed) {
          await client.query(
            `INSERT INTO app.score_audit (student_id, subject_id, term_id, actor_id, actor_role, action, old_values, new_values)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [row.student_id, subjectId, termId, req.user.id, req.user.role, prev ? 'edit' : 'enter',
              prev ? { ca1: prev.ca1, ca2: prev.ca2, exam: prev.exam } : null,
              { ca1: row.ca1, ca2: row.ca2, exam: row.exam }]
          );
        }
      }
      if (submit) {
        await client.query(
          `UPDATE app.scores SET submitted = TRUE, submitted_by = $1, submitted_at = now()
            WHERE term_id = $2 AND subject_id = $3 AND student_id = ANY($4::int[])`,
          [req.user.id, termId, subjectId, clean.map((c) => c.student_id)]
        );
        await client.query(
          `INSERT INTO app.score_audit (student_id, subject_id, term_id, actor_id, actor_role, action)
           VALUES ($1,$2,$3,$4,$5,'submit')`,
          [clean[0] ? clean[0].student_id : null, subjectId, termId, req.user.id, req.user.role]
        );
      }
    });

    audit(req, submit ? 'scores_submitted' : 'scores_saved', 'scores', `${classId}:${armId}:${subjectId}:${termId}`, { rows: clean.length });
    // Comments follow the scores: regenerate this batch's class-teacher and
    // principal remarks so nobody ever writes them by hand.
    if (clean.length) {
      await ensureComments(q, clean.map((c) => c.student_id), termId, { overwrite: true }).catch((err) => {
        console.warn('comment autogen skipped:', err.message);
      });
    }
    // Choosing a subject claims it: remember the pairing so it appears on the
    // teacher's dashboard and scope without admin setup.
    if (req.user.role === 'teacher') {
      await q(
        `INSERT INTO app.teacher_assignments (teacher_id, subject_id, class_id, arm_id, session_id)
         SELECT $1, $2, $3, $4, $5
          WHERE NOT EXISTS (
            SELECT 1 FROM app.teacher_assignments
             WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3
               AND (arm_id IS NULL OR arm_id = $4) AND session_id = $5
          )`,
        [req.user.id, subjectId, classId, armId, term.session_id]
      );
    }
    res.json({ ok: true, saved: clean.length, submitted: Boolean(submit) });
  } catch (err) {
    console.error('scores save:', err.message);
    res.status(500).json({ ok: false, error: 'Could not save the scores' });
  }
});

/* ---------------------------------------------------------- score audit */

router.get('/score-audit', async (req, res) => {
  try {
    const termId = parseInt(req.query.term_id, 10);
    const studentId = req.query.student_id ? parseInt(req.query.student_id, 10) : null;
    const limit = Math.min(200, parseInt(req.query.limit || '40', 10) || 40);
    if (!termId) return res.status(400).json({ ok: false, error: 'term_id is required' });
    const rows = await many(
      `SELECT a.id, a.student_id, COALESCE(st.full_name, 'Former student') AS student_name, s.name AS subject_name,
              a.actor_id, u.full_name AS actor_name, a.actor_role, a.action, a.old_values, a.new_values, a.reason, a.at
         FROM app.score_audit a
         LEFT JOIN app.students st ON st.id = a.student_id
         LEFT JOIN app.subjects s ON s.id = a.subject_id
         LEFT JOIN app.users u ON u.id = a.actor_id
        WHERE a.term_id = $1 AND ($2::int IS NULL OR a.student_id = $2)
        ORDER BY a.id DESC LIMIT $3`,
      [termId, studentId, limit]
    );
    res.json({ ok: true, rows });
  } catch (err) {
    console.error('score audit:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load the score history' });
  }
});

/* ----------------------------------------------------------- attendance */

router.get('/attendance', async (req, res) => {
  try {
    const classId = parseInt(req.query.class_id, 10);
    const armId = parseInt(req.query.arm_id, 10);
    const termId = parseInt(req.query.term_id, 10);
    const day = req.query.day ? String(req.query.day).slice(0, 10) : new Date().toISOString().slice(0, 10);
    if (!classId || !armId || !termId) return res.status(400).json({ ok: false, error: 'class, arm and term are required' });
    const term = await one('SELECT id, session_id FROM app.terms WHERE id = $1', [termId]);
    if (!term) return res.status(404).json({ ok: false, error: 'Term not found' });
    if (!(await canTeach(req.user, classId, armId, term.session_id))) {
      return res.status(403).json({ ok: false, error: 'This class is not yours' });
    }
    const students = await many(
      `SELECT st.id, st.admission_no, st.full_name,
              (SELECT status FROM app.attendance a WHERE a.student_id = st.id AND a.day = $3::date LIMIT 1) AS status
         FROM app.students st
        WHERE st.class_id = $1 AND st.arm_id = $2 AND st.status = 'active'
        ORDER BY st.full_name`,
      [classId, armId, day]
    );
    const totals = await many(
      `SELECT student_id, status, count(*)::int AS n FROM app.attendance
        WHERE term_id = $1 AND student_id = ANY($2::int[]) GROUP BY student_id, status`,
      [termId, students.map((s) => s.id)]
    );
    const byStudent = new Map();
    for (const t of totals) {
      if (!byStudent.has(t.student_id)) byStudent.set(t.student_id, []);
      for (let i = 0; i < t.n; i += 1) byStudent.get(t.student_id).push({ status: t.status });
    }
    res.json({
      ok: true, day,
      students: students.map((s) => ({
        ...s,
        summary: attendanceSummary(byStudent.get(s.id) || []),
      })),
    });
  } catch (err) {
    console.error('attendance get:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load attendance' });
  }
});

router.post('/attendance', async (req, res) => {
  try {
    const { class_id, arm_id, term_id, day, records } = req.body || {};
    const classId = parseInt(class_id, 10), armId = parseInt(arm_id, 10), termId = parseInt(term_id, 10);
    if (!classId || !armId || !termId || !day || !Array.isArray(records)) {
      return res.status(400).json({ ok: false, error: 'class, arm, term, day and records are required' });
    }
    const term = await one('SELECT id, session_id FROM app.terms WHERE id = $1', [termId]);
    if (!term) return res.status(404).json({ ok: false, error: 'Term not found' });
    if (!(await canTeach(req.user, classId, armId, term.session_id))) {
      return res.status(403).json({ ok: false, error: 'This class is not yours' });
    }
    const allowed = new Set((await many('SELECT id FROM app.students WHERE class_id = $1 AND arm_id = $2', [classId, armId])).map((r) => r.id));
    const valid = new Set(['present', 'absent', 'late', 'excused']);
    await tx(async (client) => {
      for (const r of records) {
        const sid = parseInt(r.student_id, 10);
        if (!allowed.has(sid) || !valid.has(r.status)) continue;
        await client.query(
          `INSERT INTO app.attendance (student_id, term_id, day, status, recorded_by)
           VALUES ($1,$2,$3::date,$4,$5)
           ON CONFLICT (student_id, term_id, day) DO UPDATE SET status = EXCLUDED.status, recorded_by = EXCLUDED.recorded_by`,
          [sid, termId, String(day).slice(0, 10), r.status, req.user.id]
        );
      }
    });
    audit(req, 'attendance_record', 'attendance', `${classId}:${armId}:${String(day).slice(0, 10)}`, { rows: records.length });
    res.json({ ok: true });
  } catch (err) {
    console.error('attendance save:', err.message);
    res.status(500).json({ ok: false, error: 'Could not save attendance' });
  }
});

/* ---------------------------------------------------- behaviour ratings */

router.get('/behaviour', async (req, res) => {
  try {
    const classId = parseInt(req.query.class_id, 10);
    const armId = parseInt(req.query.arm_id, 10);
    const termId = parseInt(req.query.term_id, 10);
    if (!classId || !armId || !termId) return res.status(400).json({ ok: false, error: 'class, arm and term are required' });
    const term = await one('SELECT id, session_id FROM app.terms WHERE id = $1', [termId]);
    if (!term) return res.status(404).json({ ok: false, error: 'Term not found' });
    if (!(await canTeach(req.user, classId, armId, term.session_id))) {
      return res.status(403).json({ ok: false, error: 'This class is not yours' });
    }
    const students = await many(
      'SELECT id, admission_no, full_name FROM app.students WHERE class_id = $1 AND arm_id = $2 AND status = $3 ORDER BY full_name',
      [classId, armId, 'active']
    );
    const items = await many('SELECT id, domain, item, ord FROM app.rating_items ORDER BY domain, ord');
    const ratings = await many(
      `SELECT student_id, item_id, rating FROM app.behaviour
        WHERE term_id = $1 AND student_id = ANY($2::int[])`,
      [termId, students.map((s) => s.id)]
    );
    res.json({ ok: true, students, items, ratings });
  } catch (err) {
    console.error('behaviour get:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load the assessment sheet' });
  }
});

router.post('/behaviour', async (req, res) => {
  try {
    const { class_id, arm_id, term_id, records } = req.body || {};
    const classId = parseInt(class_id, 10), armId = parseInt(arm_id, 10), termId = parseInt(term_id, 10);
    if (!classId || !armId || !termId || !Array.isArray(records)) {
      return res.status(400).json({ ok: false, error: 'class, arm, term and records are required' });
    }
    const term = await one('SELECT id, session_id FROM app.terms WHERE id = $1', [termId]);
    if (!term) return res.status(404).json({ ok: false, error: 'Term not found' });
    if (!(await canTeach(req.user, classId, armId, term.session_id))) {
      return res.status(403).json({ ok: false, error: 'This class is not yours' });
    }
    const allowed = new Set((await many('SELECT id FROM app.students WHERE class_id = $1 AND arm_id = $2', [classId, armId])).map((r) => r.id));
    // id → domain: app.behaviour.domain is NOT NULL, and the client only sends
    // the item id. The domain is a property of the item, so read it here.
    const itemDomain = new Map((await many('SELECT id, domain FROM app.rating_items')).map((r) => [r.id, r.domain]));
    await tx(async (client) => {
      for (const r of records) {
        const sid = parseInt(r.student_id, 10), iid = parseInt(r.item_id, 10), rating = parseInt(r.rating, 10);
        if (!allowed.has(sid) || !itemDomain.has(iid)) continue;
        if (!(rating >= 1 && rating <= 5)) continue;
        await client.query(
          `INSERT INTO app.behaviour (student_id, term_id, domain, item_id, rating, assessed_by)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (student_id, term_id, item_id)
           DO UPDATE SET rating = EXCLUDED.rating, assessed_by = EXCLUDED.assessed_by, assessed_at = now()`,
          [sid, termId, itemDomain.get(iid), iid, rating, req.user.id]
        );
      }
    });
    audit(req, 'behaviour_save', 'behaviour', `${classId}:${armId}`, { rows: records.length });
    res.json({ ok: true });
  } catch (err) {
    console.error('behaviour save:', err.message);
    res.status(500).json({ ok: false, error: 'Could not save the assessment' });
  }
});

/* ---------------------------------------------- comments (form teacher) */

router.get('/comments', async (req, res) => {
  try {
    const classId = parseInt(req.query.class_id, 10);
    const armId = parseInt(req.query.arm_id, 10);
    const termId = parseInt(req.query.term_id, 10);
    if (!classId || !armId || !termId) return res.status(400).json({ ok: false, error: 'class, arm and term are required' });
    const term = await one('SELECT id, session_id FROM app.terms WHERE id = $1', [termId]);
    if (!term) return res.status(404).json({ ok: false, error: 'Term not found' });
    if (!(await canTeach(req.user, classId, armId, term.session_id))) {
      return res.status(403).json({ ok: false, error: 'This class is not yours' });
    }
    // Comments are auto-generated from the results — fill any gaps first so
    // the list is always complete.
    await ensureClassComments(q, classId, armId, termId).catch((err) => {
      console.warn('comment autogen skipped:', err.message);
    });
    const students = await many(
      `SELECT st.id, st.admission_no, st.full_name, ra.teacher_comment, ra.principal_comment, ra.status
         FROM app.students st
         LEFT JOIN app.result_approvals ra ON ra.student_id = st.id AND ra.term_id = $3
        WHERE st.class_id = $1 AND st.arm_id = $2 AND st.status = 'active'
        ORDER BY st.full_name`,
      [classId, armId, termId]
    );
    res.json({ ok: true, students });
  } catch (err) {
    console.error('comments get:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load comments' });
  }
});

router.post('/comments', async (req, res) => {
  try {
    const { class_id, arm_id, term_id, student_id } = req.body || {};
    const classId = parseInt(class_id, 10), armId = parseInt(arm_id, 10), termId = parseInt(term_id, 10), studentId = parseInt(student_id, 10);
    if (!classId || !armId || !termId || !studentId) return res.status(400).json({ ok: false, error: 'Missing fields' });
    const term = await one('SELECT id, session_id FROM app.terms WHERE id = $1', [termId]);
    if (!term) return res.status(404).json({ ok: false, error: 'Term not found' });
    if (!(await isFormTeacher(req.user, classId, armId, term.session_id))) {
      return res.status(403).json({ ok: false, error: 'Only the form teacher can manage class comments' });
    }
    const published = await one('SELECT status FROM app.result_approvals WHERE student_id = $1 AND term_id = $2', [studentId, termId]);
    if (published && ['approved', 'published'].includes(published.status)) {
      return res.status(423).json({ ok: false, error: 'Result is locked' });
    }
    // Comments are generated from the results — never typed. Any text sent
    // here is ignored; the remark is regenerated from the student's scores.
    await ensureComments(q, [studentId], termId, { overwrite: true });
    const row = await one(
      'SELECT teacher_comment, principal_comment FROM app.result_approvals WHERE student_id = $1 AND term_id = $2',
      [studentId, termId]
    );
    audit(req, 'teacher_comment', 'result_approval', studentId, { term_id: termId, auto: true });
    res.json({ ok: true, auto: true, teacher_comment: row ? row.teacher_comment : null, principal_comment: row ? row.principal_comment : null });
  } catch (err) {
    console.error('comment save:', err.message);
    res.status(500).json({ ok: false, error: 'Could not generate the comment' });
  }
});

module.exports = router;
