'use strict';

const { many, one } = require('../db');
const {
  totalScore, gradeFor, rankByAverage, averageOf, attendanceSummary, r2, ordinal,
} = require('./academics');

async function getSettings() {
  const rows = await many('SELECT key, value FROM app.settings');
  const out = {};
  for (const r of rows) out[r.key] = r.value;
  return out;
}

async function getDefaultBands() {
  return many(
    `SELECT b.min_mark, b.max_mark, b.grade, b.remark
       FROM app.grade_bands b
       JOIN app.grading_scales g ON g.id = b.scale_id AND g.is_default
      ORDER BY b.min_mark DESC`
  );
}

/** Subjects registered for a class — optionally for one department:
 *  cores (department_id NULL) always apply, plus the department's own subjects.
 *  With no departmentId, every mapped subject of the class is returned.
 *  Ordered by the class's own subject order (class_subjects.ord). */
async function subjectsForClass(classId, departmentId) {
  return many(
    `SELECT s.id, s.name, s.code, MIN(COALESCE(cs.ord, s.ord)) AS sort_ord
       FROM app.class_subjects cs JOIN app.subjects s ON s.id = cs.subject_id
      WHERE cs.class_id = $1
        AND ($2::int IS NULL OR cs.department_id IS NULL OR cs.department_id = $2)
      GROUP BY s.id, s.name, s.code
      ORDER BY sort_ord, s.name`,
    [classId, departmentId ?? null]
  );
}

/** The students of a class+arm who count for positions in a term. */
async function studentsInArm(classId, armId, termId) {
  // Active students in the class, plus inactive ones who already have scores
  // this term (their results should still show). Order: name for stable lists.
  return many(
    `SELECT st.id, st.admission_no, st.full_name, st.gender, st.dob, st.status, st.is_demo,
            (st.photo IS NOT NULL) AS has_photo
       FROM app.students st
      WHERE st.class_id = $1 AND st.arm_id = $2
        AND (st.status = 'active'
             OR EXISTS (SELECT 1 FROM app.scores sc WHERE sc.student_id = st.id AND sc.term_id = $3))
      ORDER BY st.full_name`,
    [classId, armId, termId]
  );
}

/**
 * Compute the class ranking table for one class+arm+term.
 * Returns Map student_id → { average, total, position, tied, count, subjectAvg }.
 */
async function classRanking(classId, armId, termId, bands) {
  const subjects = await subjectsForClass(classId);
  const students = await studentsInArm(classId, armId, termId);
  const ids = students.map((s) => s.id);
  if (!ids.length) return { students, subjects, ranking: new Map(), subjectAverages: new Map() };

  const scoreRows = await many(
    `SELECT student_id, subject_id, ca1, ca2, exam
       FROM app.scores WHERE term_id = $1 AND student_id = ANY($2::int[])`,
    [termId, ids]
  );

  const byStudent = new Map();
  const perSubject = new Map();      // subject_id → [totals]
  for (const row of scoreRows) {
    const total = totalScore(row.ca1, row.ca2, row.exam);
    if (!byStudent.has(row.student_id)) byStudent.set(row.student_id, new Map());
    byStudent.get(row.student_id).set(row.subject_id, total);
    if (total !== null) {
      if (!perSubject.has(row.subject_id)) perSubject.set(row.subject_id, []);
      perSubject.get(row.subject_id).push(total);
    }
  }

  const rows = students.map((s) => {
    const per = byStudent.get(s.id) || new Map();
    // average over the subjects the class offers that this student has a score for
    const totals = subjects.map((sub) => per.get(sub.id)).filter((t) => t !== undefined && t !== null);
    const total = totals.length ? r2(totals.reduce((a, b) => a + b, 0)) : null;
    const average = averageOf(totals);
    return { student_id: s.id, total, average };
  });

  const positions = rankByAverage(rows);
  const ranking = new Map();
  for (const r of rows) {
    const p = positions.get(r.student_id) || null;
    ranking.set(r.student_id, {
      total: r.total,
      average: r.average,
      position: p ? p.position : null,
      tied: p ? p.tied : false,
      subjectsScored: r.average === null ? 0 : undefined,
    });
  }
  const subjectAverages = new Map();
  for (const [sid, totals] of perSubject) subjectAverages.set(sid, averageOf(totals));
  return { students, subjects, ranking, subjectAverages };
}

/**
 * Full report card for one student in one term.
 * Used by the public result checker AND by printable report cards, so the
 * numbers can never differ between the two.
 */
async function buildReportCard(studentId, termId) {
  const student = await one(
    `SELECT st.id, st.admission_no, st.full_name, st.dob, st.gender,
            st.guardian_name, st.guardian_phone, st.status, st.is_demo,
            st.department_id,
            st.photo IS NOT NULL AS has_photo,
            c.id AS class_id, c.name AS class_name, c.section,
            a.id AS arm_id, a.name AS arm_name,
            t.id AS term_id, t.number AS term_number, t.next_resumption_on,
            s.id AS session_id, s.name AS session_name
       FROM app.students st
       JOIN app.classes c ON c.id = st.class_id
       JOIN app.arms a ON a.id = st.arm_id
       CROSS JOIN app.terms t
       CROSS JOIN app.sessions s
      WHERE st.id = $1 AND t.id = $2 AND s.id = t.session_id`,
    [studentId, termId]
  );
  if (!student) return null;

  const bands = await getDefaultBands();
  const { subjects, ranking, subjectAverages } = await classRanking(
    student.class_id, student.arm_id, termId, bands
  );
  // SS departments: the card shows the student's own subjects (cores + theirs)
  const cardSubjects = student.department_id
    ? await subjectsForClass(student.class_id, student.department_id)
    : subjects;

  const scores = await many(
    `SELECT subject_id, ca1, ca2, exam, submitted FROM app.scores
      WHERE student_id = $1 AND term_id = $2`,
    [studentId, termId]
  );
  const bySubject = new Map(scores.map((s) => [s.subject_id, s]));

  const subjectRows = cardSubjects.map((sub) => {
    const sc = bySubject.get(sub.id) || {};
    const total = totalScore(sc.ca1, sc.ca2, sc.exam);
    const g = gradeFor(total, bands);
    return {
      subject_id: sub.id,
      subject: sub.name,
      ca1: sc.ca1 === undefined ? null : Number(sc.ca1),
      ca2: sc.ca2 === undefined ? null : Number(sc.ca2),
      exam: sc.exam === undefined ? null : Number(sc.exam),
      total,
      grade: g.grade,
      remark: g.remark,
      class_average: subjectAverages.get(sub.id) ?? null,
      submitted: Boolean(sc.submitted),
    };
  }).filter((r) => r.total !== null || true); // keep every subject of the class

  const mine = ranking.get(studentId) || { total: null, average: null, position: null, tied: false };

  const attRows = await many(
    'SELECT status FROM app.attendance WHERE student_id = $1 AND term_id = $2',
    [studentId, termId]
  );

  const behaviour = await many(
    `SELECT ri.domain, ri.item, ri.ord, b.rating
       FROM app.behaviour b
       JOIN app.rating_items ri ON ri.id = b.item_id
      WHERE b.student_id = $1 AND b.term_id = $2
      ORDER BY ri.domain, ri.ord`,
    [studentId, termId]
  );
  const affective = behaviour.filter((b) => b.domain === 'affective');
  const psychomotor = behaviour.filter((b) => b.domain === 'psychomotor');

  const approval = await one(
    `SELECT status, teacher_comment, principal_comment, published_at
       FROM app.result_approvals WHERE student_id = $1 AND term_id = $2`,
    [studentId, termId]
  );

  const settings = await getSettings();
  const classSize = (await studentsInArm(student.class_id, student.arm_id, termId)).length;

  const classTeacher = await one(
    `SELECT u.full_name
       FROM app.form_teachers ft JOIN app.users u ON u.id = ft.teacher_id
      WHERE ft.class_id = $1 AND ft.arm_id = $2 AND ft.session_id = $3`,
    [student.class_id, student.arm_id, student.session_id]
  );

  return {
    generated_at: new Date().toISOString(),
    school: settings.school || {},
    assessment: settings.assessment || { ca1: 10, ca2: 30, exam: 60 },
    rating_scale: settings.rating_scale || { max: 5 },
    student: {
      id: student.id,
      admission_no: student.admission_no,
      full_name: student.full_name,
      dob: student.dob,
      gender: student.gender,
      guardian_name: student.guardian_name,
      status: student.status,
      is_demo: student.is_demo,
      has_photo: student.has_photo,
      class_id: student.class_id,
      class_name: student.class_name,
      arm: student.arm_name,
      section: student.section,
    },
    term: {
      id: student.term_id,
      number: student.term_number,
      session: student.session_name,
      next_resumption: student.next_resumption_on,
    },
    subjects: subjectRows,
    totals: {
      total: mine.total,
      average: mine.average,
      position: mine.position,
      tied: mine.tied,
      class_size: classSize,
    },
    attendance: attendanceSummary(attRows),
    affective,
    psychomotor,
    comments: {
      teacher: approval ? approval.teacher_comment : null,
      principal: approval ? approval.principal_comment : null,
    },
    bands: (bands || []).map((b) => ({
      min_mark: Number(b.min_mark), max_mark: Number(b.max_mark), grade: b.grade, remark: b.remark,
    })),
    class_teacher: classTeacher ? classTeacher.full_name : null,
    status: approval ? approval.status : 'draft',
    published_at: approval ? approval.published_at : null,
  };
}

/**
 * Broadsheet: every student of a class+arm in a term, every subject.
 */
async function buildBroadsheet(classId, armId, termId) {
  const bands = await getDefaultBands();
  const { students, subjects, ranking, subjectAverages } = await classRanking(classId, armId, termId, bands);
  const ids = students.map((s) => s.id);
  const scoreRows = ids.length
    ? await many(
        'SELECT student_id, subject_id, ca1, ca2, exam FROM app.scores WHERE term_id = $1 AND student_id = ANY($2::int[])',
        [termId, ids]
      )
    : [];

  const grid = new Map();
  for (const r of scoreRows) {
    const total = totalScore(r.ca1, r.ca2, r.exam);
    if (!grid.has(r.student_id)) grid.set(r.student_id, new Map());
    grid.get(r.student_id).set(r.subject_id, total);
  }

  const rows = students.map((s) => {
    const mine = grid.get(s.id) || new Map();
    const rank = ranking.get(s.id) || {};
    return {
      student_id: s.id,
      admission_no: s.admission_no,
      full_name: s.full_name,
      scores: subjects.map((sub) => {
        const total = mine.get(sub.id);
        const g = total === undefined || total === null ? { grade: null, remark: null } : gradeFor(total, bands);
        return { subject_id: sub.id, total: total === undefined ? null : total, grade: g.grade };
      }),
      total: rank.total ?? null,
      average: rank.average ?? null,
      position: rank.position ?? null,
      tied: Boolean(rank.tied),
    };
  });

  // best performer / averages per subject for the analytics strip
  return {
    subjects: subjects.map((s) => ({
      id: s.id,
      name: s.name,
      class_average: subjectAverages.get(s.id) ?? null,
    })),
    rows: rows.sort((a, b) => {
      if (a.position && b.position) return a.position - b.position;
      if (a.position) return -1;
      if (b.position) return 1;
      return a.full_name.localeCompare(b.full_name);
    }),
  };
}

/** Class-level analytics for dashboards. */
async function classAnalytics(termId) {
  const classes = await many(
    `SELECT c.id, c.name, c.ord, a.id AS arm_id, a.name AS arm_name
       FROM app.classes c JOIN app.arms a ON a.class_id = c.id
      ORDER BY c.ord, a.name`
  );
  const bands = await getDefaultBands();
  const out = [];
  for (const c of classes) {
    const { ranking } = await classRanking(c.id, c.arm_id, termId, bands);
    const avgs = [...ranking.values()].map((r) => r.average).filter((v) => v !== null);
    const count = (await studentsInArm(c.id, c.arm_id, termId)).length;
    if (!count) continue;
    out.push({
      class_id: c.id,
      class_name: `${c.name} ${c.arm_name}`,
      students: count,
      average: avgOrNull(avgs),
    });
  }
  return out;
}

function avgOrNull(arr) {
  if (!arr.length) return null;
  return r2(arr.reduce((a, b) => a + b, 0) / arr.length);
}

module.exports = { getSettings, getDefaultBands, subjectsForClass, studentsInArm, classRanking, buildReportCard, buildBroadsheet, classAnalytics, ordinal };
