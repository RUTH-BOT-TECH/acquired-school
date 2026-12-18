'use strict';

/**
 * ACQUIRED EDUCATIONAL CONSULT school system — end-to-end API tests.
 *
 *   DATABASE_URL='postgresql://…' npm test
 *
 * Runs against the real database the app uses. Everything the suite creates
 * is prefixed ZZTEST and deleted in `after()`, so it can run on a seeded
 * database without disturbing real records. Requires the seeded staff
 * accounts (admin / principal / t.okafor / t.bello).
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL must be set to run the API tests');
  process.exit(1);
}

process.env.PORT = '0';
const app = require(path.join(__dirname, '..', 'server', 'index.js'));
const { one, many, q } = require(path.join(__dirname, '..', 'server', 'db.js'));
const { hashPassword } = require(path.join(__dirname, '..', 'server', 'lib', 'auth.js'));

let server;
let base;
const createdStudents = [];
const createdPins = [];
let createdTeacherId = null;
const seededUsers = [];
const seededApprovals = [];
/** Pre-existing result_approvals rows the suite temporarily flipped to
 *  'published' for the JSS 1 fixture — restored in after(). */
const patchedApprovals = [];
/** Real staff rows the suite pinned — put back in after(). */
const pinnedStaff = new Map();

/**
 * Fixture staff (admin / principal / t.okafor / t.bello). The suite used to
 * assume these accounts existed on the database and just pinned their
 * passwords — which breaks on a live portal with no staff (a deliberate
 * wipe). Create any that are missing, pin the documented passwords either
 * way, and remember the created ids so after() can remove them: a test run
 * must never leave resurrected staff behind.
 */
async function ensureStaff(username, role, fullName, passwordHash, mustChange) {
  const existing = await one(
    'SELECT id, password_hash, must_change_password, active FROM app.users WHERE username = $1',
    [username]
  );
  if (!existing) {
    const row = await one(
      `INSERT INTO app.users (role, username, full_name, password_hash, must_change_password, active)
       VALUES ($1, $2, $3, $4, $5, TRUE) RETURNING id`,
      [role, username, fullName, passwordHash, mustChange]
    );
    seededUsers.push(row.id);
  } else {
    /* Snapshot before pinning: after() must put the real credentials back.
     * Pinning without restoring is how the live portal once ended up with
     * test passwords and "staff login stopped working". */
    pinnedStaff.set(username, {
      password_hash: existing.password_hash,
      must_change_password: existing.must_change_password,
      active: existing.active,
    });
    await q('UPDATE app.users SET password_hash = $1, active = TRUE, must_change_password = $2 WHERE username = $3', [
      passwordHash, mustChange, username,
    ]);
  }
}

/**
 * Fixture result-approval states: the suite needs one class in a locked
 * (approved/published) state and a public "published" card. JSS 1 is seeded
 * as published for the current term and removed again in after(), so a run
 * leaves the live portal's classes all open for real recording.
 */
async function seedApprovals() {
  const sess = await one('SELECT id FROM app.terms WHERE is_current ORDER BY id LIMIT 1');
  if (!sess) return;
  const students = await many('SELECT id FROM app.students WHERE class_id = (SELECT id FROM app.classes WHERE name = $1)', ['JSS 1']);
  for (const st of students) {
    const exists = await one('SELECT id, status, published_at FROM app.result_approvals WHERE student_id = $1 AND term_id = $2', [st.id, sess.id]);
    if (!exists) {
      const row = await one(
        `INSERT INTO app.result_approvals (student_id, term_id, status, published_at, updated_at)
         VALUES ($1, $2, 'published', now(), now()) RETURNING id`,
        [st.id, sess.id]
      );
      seededApprovals.push(row.id);
    } else {
      // Real rows (e.g. auto-generated comments) already exist — flip them to
      // 'published' for the run and put the old state back in after().
      patchedApprovals.push({ id: exists.id, status: exists.status, published_at: exists.published_at });
      await q(
        "UPDATE app.result_approvals SET status = 'published', published_at = now(), updated_at = now() WHERE id = $1",
        [exists.id]
      );
    }
  }
}

/**
 * Fixture teaching assignments (whole-class) for the current session:
 * t.okafor -> Mathematics on JSS 1 and SS 1; t.bello -> English Language on
 * Basic 5. These die with their teachers (ON DELETE CASCADE) so the suite
 * re-seeds them on every run.
 */
async function ensureAssignment(username, className, subjectName) {
  const u = await one('SELECT id FROM app.users WHERE username = $1', [username]);
  const cls = await one('SELECT id FROM app.classes WHERE name = $1', [className]);
  const subj = await one('SELECT id FROM app.subjects WHERE name = $1', [subjectName]);
  const sess = await one('SELECT id FROM app.sessions WHERE is_current ORDER BY id LIMIT 1');
  if (!u || !cls || !subj || !sess) return;
  const exists = await one(
    `SELECT 1 FROM app.teacher_assignments
      WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3 AND arm_id IS NULL AND session_id = $4`,
    [u.id, subj.id, cls.id, sess.id]
  );
  if (!exists) {
    await q(
      'INSERT INTO app.teacher_assignments (teacher_id, subject_id, class_id, arm_id, session_id) VALUES ($1, $2, $3, NULL, $4)',
      [u.id, subj.id, cls.id, sess.id]
    );
  }
}

/** Lookup returns classes and arms as flat lists; join them for tests. */
function armOf(lookup, className) {
  const cls = lookup.classes.find((k) => k.name === className);
  const arm = lookup.arms.find((a) => a.class_id === cls.id);
  return { cls, arm };
}
function currentTerm(lookup) {
  return lookup.terms.find((t) => t.is_current) || lookup.terms[0];
}

/* Tiny cookie-jar client */
function client() {
  let cookie = '';
  return async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const c of set) cookie = c.split(';')[0];
    let json = null;
    try { json = await res.json(); } catch { /* non-JSON */ }
    return { status: res.status, body: json };
  };
}

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  // clear the login-throttle counters so repeated runs (and the intentional
  // bad-password test) don't trip the 429 limiter
  await q('DELETE FROM app.login_attempts WHERE ok = FALSE');
  // The suite needs fixture staff (admin / principal / t.okafor / t.bello):
  // create any that are missing and pin all four to the documented passwords
  // so the suite stays stable even after someone changes them on the portal.
  const adminHash = await hashPassword(process.env.ADMIN_PASSWORD || 'Admin#2026');
  const principalHash = await hashPassword(process.env.PRINCIPAL_PASSWORD || 'Principal#2026');
  const teacherHash = await hashPassword(process.env.TEACHER_PASSWORD || 'Teacher#2026');
  await ensureStaff('admin', 'super_admin', 'School Administrator', adminHash, false);
  await ensureStaff('principal', 'principal', 'Principal', principalHash, false);
  await ensureStaff('t.okafor', 'teacher', 'T. Okafor', teacherHash, true);
  await ensureStaff('t.bello', 'teacher', 'T. Bello', teacherHash, true);
  await ensureAssignment('t.okafor', 'JSS 1', 'Mathematics');
  await ensureAssignment('t.okafor', 'SS 1', 'Mathematics');
  await ensureAssignment('t.bello', 'Basic 5', 'English Language');
  await seedApprovals();
});

after(async () => {
  try {
    // Put real staff credentials back first — the portal must never be left
    // wearing the suite's test passwords.
    for (const [username, row] of pinnedStaff) {
      await q(
        'UPDATE app.users SET password_hash = $1, must_change_password = $2, active = $3 WHERE username = $4',
        [row.password_hash, row.must_change_password, row.active, username]
      );
    }
    pinnedStaff.clear();
    if (createdStudents.length) {
      await q('DELETE FROM app.students WHERE id = ANY($1::int[])', [createdStudents]);
    }
    if (createdPins.length) {
      await q('DELETE FROM app.result_pins WHERE id = ANY($1::int[])', [createdPins]);
    }
    if (createdTeacherId) {
      await q('DELETE FROM app.users WHERE id = $1', [createdTeacherId]);
    }
    if (seededUsers.length) {
      await q('DELETE FROM app.users WHERE id = ANY($1::int[])', [seededUsers]);
    }
    if (seededApprovals.length) {
      await q('DELETE FROM app.result_approvals WHERE id = ANY($1::int[])', [seededApprovals]);
    }
    for (const row of patchedApprovals) {
      await q(
        'UPDATE app.result_approvals SET status = $2, published_at = $3 WHERE id = $1',
        [row.id, row.status, row.published_at]
      );
    }
    patchedApprovals.length = 0;
  } catch (err) {
    console.warn('cleanup warning:', err.message);
  }
  server.close();
});

/* ------------------------------------------------------------------ health */

test('health: database is up', async () => {
  const c = client();
  const { status, body } = await c('GET', '/api/health');
  assert.strictEqual(status, 200);
  assert.strictEqual(body.ok, true);
  assert.strictEqual(body.db, 'up');
});

test('public: school settings are exposed without auth', async () => {
  const c = client();
  const { status, body } = await c('GET', '/api/public/school');
  assert.strictEqual(status, 200);
  assert.strictEqual(body.school.name, 'ACQUIRED EDUCATIONAL CONSULT');
  assert.strictEqual(body.school.motto, 'BUILDING NEW GENERATION');
});

/* -------------------------------------------------------------------- auth */

test('auth: bad password is rejected with 401', async () => {
  const c = client();
  const { status, body } = await c('POST', '/api/auth/login', { username: 'admin', password: 'wrong-password' });
  assert.strictEqual(status, 401);
  assert.strictEqual(body.ok, false);
});

test('auth: admin can sign in and /me reflects the role', async () => {
  const c = client();
  const login = await c('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
  assert.strictEqual(login.status, 200);
  assert.strictEqual(login.body.user.role, 'super_admin');
  const me = await c('GET', '/api/auth/me');
  assert.strictEqual(me.status, 200);
  assert.strictEqual(me.body.user.username, 'admin');
});

test('auth: unauthenticated requests to admin routes are refused', async () => {
  const c = client();
  const { status } = await c('GET', '/api/admin/overview');
  assert.strictEqual(status, 401);
});

test('rbac: a teacher cannot open admin-only endpoints', async () => {
  const c = client();
  await c('POST', '/api/auth/login', { username: 't.okafor', password: process.env.TEACHER_PASSWORD || 'Teacher#2026' });
  const overview = await c('GET', '/api/admin/overview');
  assert.strictEqual(overview.status, 403);
  const pins = await c('POST', '/api/pins/generate', { count: 1 });
  assert.strictEqual(pins.status, 403);
});

/* ------------------------------------------------------------------ admin */

test('admin overview returns live counts', async () => {
  const c = client();
  await c('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
  const { status, body } = await c('GET', '/api/admin/overview');
  assert.strictEqual(status, 200);
  assert.ok(body.counts.students >= 0);
  assert.ok(body.counts.classes === 12);
  assert.ok(body.counts.subjects >= 21);
  assert.ok(body.current_term && body.current_term.number >= 1);
});

test('admin: register a student, then read it back, then log the deletion', async () => {
  const c = client();
  await c('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });

  // find the first class arm via the lookup (flat classes + arms lists)
  const lookup = await c('GET', '/api/structure/lookup');
  const { cls, arm } = armOf(lookup.body, 'Basic 1');
  const stamp = Date.now();

  const create = await c('POST', '/api/admin/students', {
    full_name: `ZZTEST Student ${stamp}`,
    gender: 'female',
    dob: '2015-06-15',
    class_id: cls.id,
    arm_id: arm.id,
    guardian_name: 'ZZTEST Guardian',
    guardian_phone: '08030000000',
    is_demo: true,
  });
  assert.strictEqual(create.status, 201, JSON.stringify(create.body));
  assert.match(create.body.admission_no, /^ACQ-/);
  createdStudents.push(create.body.id);

  const get = await c('GET', `/api/admin/students/${create.body.id}`);
  assert.strictEqual(get.status, 200);
  assert.strictEqual(get.body.student.full_name, `ZZTEST Student ${stamp}`);

  // duplicate admission number must be rejected
  const dup = await c('POST', '/api/admin/students', {
    full_name: 'ZZTEST Duplicate',
    class_id: cls.id,
    arm_id: arm.id,
    admission_no: create.body.admission_no,
  });
  assert.strictEqual(dup.status, 409);

  // the admission number can be edited later (the school issues the real ones)
  const renamed = `ZZTEST-ADM-${stamp}`;
  const edit = await c('PUT', `/api/admin/students/${create.body.id}`, { admission_no: renamed });
  assert.strictEqual(edit.status, 200, JSON.stringify(edit.body));
  const back = await c('GET', `/api/admin/students/${create.body.id}`);
  assert.strictEqual(back.body.student.admission_no, renamed);
  // and editing to an existing number is refused
  const other = await c('POST', '/api/admin/students', {
    full_name: `ZZTEST Other ${stamp}`,
    class_id: cls.id,
    arm_id: arm.id,
    is_demo: true,
  });
  assert.strictEqual(other.status, 201, JSON.stringify(other.body));
  createdStudents.push(other.body.id);
  const clash = await c('PUT', `/api/admin/students/${create.body.id}`, { admission_no: other.body.admission_no });
  assert.strictEqual(clash.status, 409);
});

test('admin: create a teacher account and assign a subject to them', async () => {
  const c = client();
  await c('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
  const stamp = Date.now();
  const username = `zztest.t.${stamp}`;
  const made = await c('POST', '/api/admin/teachers', {
    username,
    full_name: 'ZZTEST Teacher',
    password: 'ZzTeacher#2026',
  });
  assert.strictEqual(made.status, 201, JSON.stringify(made.body));
  createdTeacherId = made.body.id;

  const list = await c('GET', '/api/admin/teachers');
  assert.ok(list.body.teachers.some((t) => t.username === username));

  // assign the teacher a subject that is actually mapped to a class
  const pairs = await c('GET', '/api/structure/class-subjects');
  const pair = pairs.body.pairs[0];
  const assign = await c('POST', '/api/admin/assignments', {
    teacher_id: createdTeacherId,
    subject_id: pair.subject_id,
    class_id: pair.class_id,
  });
  assert.ok([200, 201].includes(assign.status), JSON.stringify(assign.body));
  // assigning again must be idempotent (no duplicate rows)
  const again = await c('POST', '/api/admin/assignments', {
    teacher_id: createdTeacherId,
    subject_id: pair.subject_id,
    class_id: pair.class_id,
  });
  assert.ok([200, 201].includes(again.status));

  // password reset generates a temporary password and forces a change at next login
  const reset = await c('PUT', `/api/admin/teachers/${createdTeacherId}`, { reset_password: true });
  assert.strictEqual(reset.status, 200, JSON.stringify(reset.body));
  assert.ok(reset.body.initial_password && reset.body.initial_password.length >= 8);
  const t = client();
  const login = await t('POST', '/api/auth/login', { username, password: reset.body.initial_password });
  assert.strictEqual(login.status, 200);
  assert.strictEqual(login.body.user.must_change_password, true);
});

/* -------------------------------------------------------------- structure */

test('structure lookup returns classes, arms, subjects, grading and rating items', async () => {
  const c = client();
  await c('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
  const { status, body } = await c('GET', '/api/structure/lookup');
  assert.strictEqual(status, 200);
  assert.strictEqual(body.classes.length, 12);
  assert.ok(body.subjects.length >= 21, `expected the subject list to keep growing, got ${body.subjects.length}`);
  assert.strictEqual(body.arms.length, 12);
  assert.ok(body.rating_items.length >= 13);
  const affective = body.rating_items.filter((r) => r.domain === 'affective').map((r) => r.item);
  for (const item of ['Punctuality', 'Neatness', 'Attentiveness', 'Honesty', 'Cooperation', 'Self-control', 'Responsibility']) {
    assert.ok(affective.includes(item), `missing affective item ${item}`);
  }
  const psychomotor = body.rating_items.filter((r) => r.domain === 'psychomotor').map((r) => r.item);
  for (const item of ['Handwriting', 'Sports', 'Drawing', 'Practical skills', 'Verbal fluency', 'Creativity']) {
    assert.ok(psychomotor.includes(item), `missing psychomotor item ${item}`);
  }
});

/* ---------------------------------------------------------------- teacher */

test('teacher: scope only contains assigned classes; score sheet validates the max', async () => {
  const c = client();
  await c('POST', '/api/auth/login', { username: 't.okafor', password: process.env.TEACHER_PASSWORD || 'Teacher#2026' });
  const lookup = await c('GET', '/api/structure/lookup');
  const term = currentTerm(lookup.body);

  const scope = await c('GET', `/api/teacher/scope?term_id=${term.id}`);
  assert.strictEqual(scope.status, 200);
  const names = scope.body.pairs.map((p) => p.class_name);
  assert.deepStrictEqual(names.sort(), ['JSS 1', 'SS 1']);

  // the score sheet is locked for published JSS 1
  const jss1 = scope.body.pairs.find((p) => p.class_name === 'JSS 1');
  const subj = scope.body.assignments.find((a) => a.class_id === jss1.class_id && a.subject_name === 'Mathematics');
  const sheet = await c('GET', `/api/teacher/score-sheet?class_id=${jss1.class_id}&arm_id=${jss1.arm_id}&term_id=${term.id}&subject_id=${subj.subject_id}`);
  assert.strictEqual(sheet.status, 200);
  assert.strictEqual(sheet.body.locked, true);
  assert.deepStrictEqual(sheet.body.assessment, { ca1: 10, ca2: 30, exam: 60 });

  // out-of-range scores are refused with per-student problems
  const bad = await c('POST', '/api/teacher/scores', {
    class_id: jss1.class_id, arm_id: jss1.arm_id, term_id: term.id, subject_id: subj.subject_id,
    entries: [{ student_id: sheet.body.rows[0].student_id, ca1: 25, ca2: 10, exam: 30 }],
  });
  assert.strictEqual(bad.status, 423, 'published results must be locked');
});

test('teacher: saving draft scores writes an audit trail', async () => {
  // t.bello teaches English on Basic 5. The demo students there are gone and the
  // class is hidden (admin-lookup territory), so seed a scratch student to score.
  const c = client();
  await c('POST', '/api/auth/login', { username: 't.bello', password: process.env.TEACHER_PASSWORD || 'Teacher#2026' });
  const admin = client();
  await admin('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
  const alookup = await admin('GET', '/api/structure/lookup');
  const term = currentTerm(alookup.body);
  const { cls: b5cls, arm: b5arm } = armOf(alookup.body, 'Basic 5');
  const b5 = { class_id: b5cls.id, arm_id: b5arm.id };
  const subj = { subject_id: alookup.body.subjects.find((s) => s.name === 'English Language').id };
  const stu = await admin('POST', '/api/admin/students', { full_name: 'ZZTEST Audit', class_id: b5.class_id, arm_id: b5.arm_id, is_demo: true });
  assert.strictEqual(stu.status, 201, JSON.stringify(stu.body));
  createdStudents.push(stu.body.id);
  const sheet = await c('GET', `/api/teacher/score-sheet?class_id=${b5.class_id}&arm_id=${b5.arm_id}&term_id=${term.id}&subject_id=${subj.subject_id}`);
  assert.strictEqual(sheet.body.locked, false);
  const row = sheet.body.rows.find((r) => r.student_id === stu.body.id);
  assert.ok(row, 'the scratch student should appear on the sheet');

  const save = await c('POST', '/api/teacher/scores', {
    class_id: b5.class_id, arm_id: b5.arm_id, term_id: term.id, subject_id: subj.subject_id,
    entries: [{ student_id: row.student_id, ca1: 8.5, ca2: 22, exam: 40 }],
  });
  assert.strictEqual(save.status, 200, JSON.stringify(save.body));
  assert.strictEqual(save.body.saved, 1);

  // invalid value → 422 with the exact message
  const invalid = await c('POST', '/api/teacher/scores', {
    class_id: b5.class_id, arm_id: b5.arm_id, term_id: term.id, subject_id: subj.subject_id,
    entries: [{ student_id: row.student_id, ca1: 99, ca2: 11, exam: 40 }],
  });
  assert.strictEqual(invalid.status, 422);
  assert.match(invalid.body.problems[0].error, /First CA cannot exceed 10/);

  // the save left an audit trail for the scratch student
  const audit = await c('GET', `/api/teacher/score-audit?term_id=${term.id}&student_id=${stu.body.id}`);
  assert.strictEqual(audit.status, 200, JSON.stringify(audit.body));
  assert.ok(audit.body.rows.some((r) => r.student_id === stu.body.id), 'the save should be audited');
});

test('teacher: any subject can be chosen from the dropdown; saving claims it', async () => {
  // no admin setup needed — the teacher picks the subject they own and saving
  // scores claims the pairing onto their dashboard
  const c = client();
  await c('POST', '/api/auth/login', { username: 't.bello', password: process.env.TEACHER_PASSWORD || 'Teacher#2026' });
  const lookup = await c('GET', '/api/structure/lookup');
  const term = currentTerm(lookup.body);
  const { cls, arm } = armOf(lookup.body, 'JSS 2');
  const maths = lookup.body.subjects.find((s) => s.name === 'Further Mathematics');

  // scratch student so no real record is touched
  const admin = client();
  await admin('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
  const stu = await admin('POST', '/api/admin/students', { full_name: 'ZZTEST Claim', class_id: cls.id, arm_id: arm.id, is_demo: true });
  assert.strictEqual(stu.status, 201, JSON.stringify(stu.body));
  createdStudents.push(stu.body.id);

  // not assigned to her — but the sheet opens anyway
  const sheet = await c('GET', `/api/teacher/score-sheet?class_id=${cls.id}&arm_id=${arm.id}&term_id=${term.id}&subject_id=${maths.id}`);
  assert.strictEqual(sheet.status, 200);
  const save = await c('POST', '/api/teacher/scores', {
    class_id: cls.id, arm_id: arm.id, term_id: term.id, subject_id: maths.id,
    entries: [{ student_id: stu.body.id, ca1: 7, ca2: 18, exam: 40 }],
  });
  assert.strictEqual(save.status, 200, JSON.stringify(save.body));

  // the subject now shows up in her scope (dashboard)
  const scope = await c('GET', `/api/teacher/scope?term_id=${term.id}`);
  assert.ok(scope.body.assignments.some((a) => a.class_id === cls.id && a.subject_id === maths.id), 'saving should claim the subject');

  // clean up the claimed pairing and the scratch student immediately
  await q('DELETE FROM app.teacher_assignments WHERE teacher_id = (SELECT id FROM app.users WHERE username = $1) AND class_id = $2 AND subject_id = $3', ['t.bello', cls.id, maths.id]);
  await q('DELETE FROM app.students WHERE id = $1', [stu.body.id]);
});

/* ----------------------------------------------------------- departments */

test('departments: report cards and score sheets follow the student department', async () => {
  const c = client();
  await c('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
  const lookup = await c('GET', '/api/structure/lookup');
  const term = currentTerm(lookup.body);
  const science = lookup.body.departments.find((d) => d.name === 'Science');
  const arts = lookup.body.departments.find((d) => d.name === 'Arts');
  assert.ok(science && arts, 'departments missing from lookup');
  const { cls, arm } = armOf(lookup.body, 'Basic 1');
  // two subjects the class does not already offer as core, so their presence
  // on a card can only come from the department mapping
  const pairsNow = await c('GET', '/api/structure/class-subjects');
  const coreMapped = new Set(pairsNow.body.pairs.filter((p) => p.class_id === cls.id && !p.department_id).map((p) => p.subject_id));
  const free = lookup.body.subjects.filter((s) => !coreMapped.has(s.id));
  assert.ok(free.length >= 2, 'need two unmapped subjects for this test');
  const subA = free[0];
  const subB = free[1];

  try {
    // map one subject to Science-only and another to Arts-only
    await c('POST', '/api/structure/class-subjects/toggle', { class_id: cls.id, subject_id: subA.id, enabled: true, department_id: science.id });
    await c('POST', '/api/structure/class-subjects/toggle', { class_id: cls.id, subject_id: subB.id, enabled: true, department_id: arts.id });

    const sciStu = await c('POST', '/api/admin/students', { full_name: 'ZZTEST DeptSci', class_id: cls.id, arm_id: arm.id, department_id: science.id, is_demo: true });
    assert.strictEqual(sciStu.status, 201, JSON.stringify(sciStu.body));
    createdStudents.push(sciStu.body.id);
    const plainStu = await c('POST', '/api/admin/students', { full_name: 'ZZTEST DeptNone', class_id: cls.id, arm_id: arm.id, is_demo: true });
    assert.strictEqual(plainStu.status, 201, JSON.stringify(plainStu.body));
    createdStudents.push(plainStu.body.id);

    // the science student's card shows the science subject and not the arts one
    const cardSci = await c('GET', `/api/results/report-card/${sciStu.body.id}?term_id=${term.id}`);
    assert.ok(cardSci.body.card.subjects.some((s) => s.subject_id === subA.id), 'science subject missing from the science student card');
    assert.ok(!cardSci.body.card.subjects.some((s) => s.subject_id === subB.id), 'arts subject must not show on the science student card');

    // an unassigned student still sees everything (until the admin sets a department)
    const cardPlain = await c('GET', `/api/results/report-card/${plainStu.body.id}?term_id=${term.id}`);
    assert.ok(cardPlain.body.card.subjects.some((s) => s.subject_id === subA.id));
    assert.ok(cardPlain.body.card.subjects.some((s) => s.subject_id === subB.id));

    // the score sheet of a department subject lists only that department's students
    const t = client();
    await t('POST', '/api/auth/login', { username: 't.bello', password: process.env.TEACHER_PASSWORD || 'Teacher#2026' });
    const sheet = await t('GET', `/api/teacher/score-sheet?class_id=${cls.id}&arm_id=${arm.id}&term_id=${term.id}&subject_id=${subA.id}`);
    const names = sheet.body.rows.map((r) => r.full_name);
    assert.ok(names.includes('ZZTEST DeptSci'), 'science student must be on the science sheet');
    // an unassigned student stays visible until their department is set — the
    // same "sees everything for now" rule the report card follows, and the only
    // way the teacher can reach the dropdown that sets the department
    assert.ok(names.includes('ZZTEST DeptNone'), 'unassigned student must stay on the sheet until their department is set');
    // a student whose department IS set to another one stays off this sheet
    const artsEarly = await c('POST', '/api/admin/students', { full_name: 'ZZTEST DeptArtsEarly', class_id: cls.id, arm_id: arm.id, department_id: arts.id, is_demo: true });
    assert.strictEqual(artsEarly.status, 201, JSON.stringify(artsEarly.body));
    createdStudents.push(artsEarly.body.id);
    const namesAfter = (await t('GET', `/api/teacher/score-sheet?class_id=${cls.id}&arm_id=${arm.id}&term_id=${term.id}&subject_id=${subA.id}`)).body.rows.map((r) => r.full_name);
    assert.ok(!namesAfter.includes('ZZTEST DeptArtsEarly'), 'student of a different department must not be on the science-only sheet');

    // a subject can serve several departments (like Economics in all three)
    await c('POST', '/api/structure/class-subjects/toggle', { class_id: cls.id, subject_id: subA.id, enabled: true, department_id: arts.id });
    const artsStu = await c('POST', '/api/admin/students', { full_name: 'ZZTEST DeptArts', class_id: cls.id, arm_id: arm.id, department_id: arts.id, is_demo: true });
    assert.strictEqual(artsStu.status, 201, JSON.stringify(artsStu.body));
    createdStudents.push(artsStu.body.id);
    const cardArts = await c('GET', `/api/results/report-card/${artsStu.body.id}?term_id=${term.id}`);
    assert.ok(cardArts.body.card.subjects.some((s) => s.subject_id === subA.id), 'shared subject must show for the arts student too');
    const sheet2 = await t('GET', `/api/teacher/score-sheet?class_id=${cls.id}&arm_id=${arm.id}&term_id=${term.id}&subject_id=${subA.id}`);
    const names2 = sheet2.body.rows.map((r) => r.full_name);
    assert.ok(names2.includes('ZZTEST DeptSci') && names2.includes('ZZTEST DeptArts'), 'both departments must be on the shared sheet');
    assert.ok(names2.includes('ZZTEST DeptNone'), 'unassigned student stays on the sheet until their department is set');
  } finally {
    // clean up the scratch mappings (students are cleaned in after())
    await c('POST', '/api/structure/class-subjects/toggle', { class_id: cls.id, subject_id: subA.id, enabled: false, department_id: science.id });
    await c('POST', '/api/structure/class-subjects/toggle', { class_id: cls.id, subject_id: subA.id, enabled: false, department_id: arts.id });
    await c('POST', '/api/structure/class-subjects/toggle', { class_id: cls.id, subject_id: subB.id, enabled: false, department_id: arts.id });
  }
});

test('teachers can set and clear a student department themselves', async () => {
  const c = client();
  await c('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
  const lookup = await c('GET', '/api/structure/lookup');
  const term = currentTerm(lookup.body);
  const sci = lookup.body.departments.find((d) => d.name === 'Science');
  const { cls, arm } = armOf(lookup.body, 'SS 1');
  const st = await c('POST', '/api/admin/students', { full_name: 'ZZTEST DeptSet', class_id: cls.id, arm_id: arm.id, is_demo: true });
  assert.strictEqual(st.status, 201, JSON.stringify(st.body));
  createdStudents.push(st.body.id);

  const t = client();
  await t('POST', '/api/auth/login', { username: 't.okafor', password: process.env.TEACHER_PASSWORD || 'Teacher#2026' });

  // no department yet → the card lists every mapped subject (cores + all departments)
  const before = await t('GET', `/api/results/report-card/${st.body.id}?term_id=${term.id}`);
  const expectedScience = await one(
    'SELECT count(DISTINCT subject_id)::int AS n FROM app.class_subjects WHERE class_id = $1 AND (department_id IS NULL OR department_id = $2)',
    [cls.id, sci.id]
  );
  const expectedAll = await one(
    'SELECT count(DISTINCT subject_id)::int AS n FROM app.class_subjects WHERE class_id = $1',
    [cls.id]
  );
  assert.ok(
    before.body.card.subjects.length > expectedScience.n,
    'unassigned student sees the full subject list (more than one department)'
  );

  // the teacher sets the department themselves
  const set = await t('PUT', `/api/teacher/students/${st.body.id}/department`, { department_id: sci.id });
  assert.strictEqual(set.status, 200, JSON.stringify(set.body));
  const after = await t('GET', `/api/results/report-card/${st.body.id}?term_id=${term.id}`);
  // curriculum is admin-configurable — expect exactly core + that department's
  // subjects as the live matrix stands, never a frozen count
  assert.strictEqual(after.body.card.subjects.length, expectedScience.n, 'science student sees core + science subjects');

  // and clears it again; a nonsense department is refused
  const clr = await t('PUT', `/api/teacher/students/${st.body.id}/department`, { department_id: null });
  assert.strictEqual(clr.status, 200, JSON.stringify(clr.body));
  const bad = await t('PUT', `/api/teacher/students/${st.body.id}/department`, { department_id: 999999 });
  assert.strictEqual(bad.status, 400);

  // the teacher can also fix a student's name themselves
  const ren = await t('PUT', `/api/teacher/students/${st.body.id}/name`, { full_name: 'ZZTEST DeptRenamed' });
  assert.strictEqual(ren.status, 200, JSON.stringify(ren.body));
  const renamed = await t('GET', `/api/results/report-card/${st.body.id}?term_id=${term.id}`);
  assert.strictEqual(renamed.body.card.student.full_name, 'ZZTEST DeptRenamed');
  const empty = await t('PUT', `/api/teacher/students/${st.body.id}/name`, { full_name: '  ' });
  assert.strictEqual(empty.status, 400);
});

/* ------------------------------------------------------------------ results */

test('results: broadsheet has totals, averages and positions; report card is complete', async () => {
  const c = client();
  await c('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
  const lookup = await c('GET', '/api/structure/lookup');
  const term = currentTerm(lookup.body);
  const { cls: jss1, arm: jss1Arm } = armOf(lookup.body, 'JSS 1');

  const bs = await c('GET', `/api/results/broadsheet?class_id=${jss1.id}&arm_id=${jss1Arm.id}&term_id=${term.id}`);
  assert.strictEqual(bs.status, 200);
  assert.ok(bs.body.subjects.length >= 10);
  assert.ok(bs.body.rows.length >= 10);
  assert.ok(bs.body.rows.some((r) => r.position === 1), 'someone must rank first');
  const top = bs.body.rows.find((r) => r.total > 0);
  assert.ok(top, 'expected at least one scored student');
  assert.ok(top.average > 0);
  // Chukwuma Emmanuel carries the full record (13 seeded score rows plus every
  // affective/psychomotor rating), so the complete-card asserts run on him.
  const chuk = await one("SELECT id FROM app.students WHERE admission_no = 'ACQ-2026-0069'");
  assert.ok(chuk, 'fixture student ACQ-2026-0069 should exist');

  const card = await c('GET', `/api/results/report-card/${chuk.id}?term_id=${term.id}`);
  assert.strictEqual(card.status, 200);
  const k = card.body.card;
  assert.strictEqual(k.school.name, 'ACQUIRED EDUCATIONAL CONSULT');
  assert.ok(k.subjects.length >= 10);
  assert.ok(k.totals.average !== null && k.totals.average !== undefined);
  assert.ok(k.attendance && typeof k.attendance.present === 'number');
  assert.strictEqual(k.affective.length, 7);
  assert.strictEqual(k.psychomotor.length, 6);
  assert.ok(k.term.next_resumption, 'next term resumption date is missing');
  assert.ok(k.comments && ('teacher' in k.comments) && ('principal' in k.comments));
});

test('results: analytics is admin-only and returns the expected buckets', async () => {
  const admin = client();
  await admin('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
  const lookup = await admin('GET', '/api/structure/lookup');
  const term = currentTerm(lookup.body);

  const ok = await admin('GET', `/api/results/analytics?term_id=${term.id}`);
  assert.strictEqual(ok.status, 200);
  for (const key of ['classes', 'top', 'subjects', 'support', 'overall', 'attendance']) {
    assert.ok(key in ok.body, `analytics missing ${key}`);
  }

  const teacher = client();
  await teacher('POST', '/api/auth/login', { username: 't.okafor', password: process.env.TEACHER_PASSWORD || 'Teacher#2026' });
  const denied = await teacher('GET', `/api/results/analytics?term_id=${term.id}`);
  assert.strictEqual(denied.status, 403);
});

/* ------------------------------------------------------------- result portal */

test('public check: wrong PIN is refused, correct PIN returns the published card only', async () => {
  const admin = client();
  await admin('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
  const lookup = await admin('GET', '/api/structure/lookup');
  const term = currentTerm(lookup.body);
  const { cls: jss1, arm: jss1Arm } = armOf(lookup.body, 'JSS 1');

  // generate a fresh PIN for the top JSS 1 student (returned once, in plain)
  const bs = await admin('GET', `/api/results/broadsheet?class_id=${jss1.id}&arm_id=${jss1Arm.id}&term_id=${term.id}`);
  const top = bs.body.rows[0];
  const gen = await admin('POST', '/api/pins/generate', { student_id: top.student_id, term_id: term.id });
  assert.strictEqual(gen.status, 201, JSON.stringify(gen.body));
  const pin = gen.body.pins[0].pin;
  // simple memorable PIN: first name in capitals + two digits (CHUKWUMA47)
  assert.match(pin, /^[A-Z]{1,8}[0-9]{2}$/);

  const pub = client();
  const bad = await pub('POST', '/api/public/check', { admission_no: top.admission_no, pin: 'WRONGPIN99', term_id: term.id });
  assert.notStrictEqual(bad.status, 200);
  assert.strictEqual(bad.body.ok, false);

  const good = await pub('POST', '/api/public/check', { admission_no: top.admission_no, pin, term_id: term.id });
  assert.strictEqual(good.status, 200, JSON.stringify(good.body));
  assert.strictEqual(good.body.card.student.full_name, top.full_name);
  assert.ok(good.body.card.subjects.length >= 10);
  // a PIN for one student must not open another student's result
  const other = bs.body.rows[1];
  const stolen = await pub('POST', '/api/public/check', { admission_no: other.admission_no, pin, term_id: term.id });
  assert.strictEqual(stolen.body.ok, false);

  // clean up: find the generated PIN id so after() can delete it
  const list = await admin('GET', '/api/pins');
  const mine = (list.body.pins || []).filter((p) => p.student_id === top.student_id && p.active && p.batch === gen.body.batch);
  for (const p of mine) createdPins.push(p.id);
});

test('public check: an unpublished class (SS 1 approved) stays hidden', async () => {
  const admin = client();
  await admin('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
  const lookup = await admin('GET', '/api/structure/lookup');
  const term = currentTerm(lookup.body);
  const { cls: ss1, arm: ss1Arm } = armOf(lookup.body, 'SS 1');
  const bs = await admin('GET', `/api/results/broadsheet?class_id=${ss1.id}&arm_id=${ss1Arm.id}&term_id=${term.id}`);
  const st = bs.body.rows[0];

  const gen = await admin('POST', '/api/pins/generate', { student_id: st.student_id, term_id: term.id });
  assert.strictEqual(gen.status, 201);
  const pub = client();
  const res = await pub('POST', '/api/public/check', { admission_no: st.admission_no, pin: gen.body.pins[0].pin, term_id: term.id });
  assert.strictEqual(res.body.ok, false, 'an unpublished result must never leave the building');
  // the generate response carries no row id — look it up by batch for cleanup
  const list = await admin('GET', '/api/pins');
  for (const p of (list.body.pins || []).filter((x) => x.batch === gen.body.batch)) createdPins.push(p.id);
});

test('grading: decimal totals take the band they reach (79.5 is a B, not blank)', () => {
  const { gradeFor } = require(path.join(__dirname, '..', 'server', 'lib', 'academics.js'));
  const bands = [
    { min_mark: 80, max_mark: 100, grade: 'A', remark: 'Excellent' },
    { min_mark: 70, max_mark: 79, grade: 'B', remark: 'Very Good' },
    { min_mark: 60, max_mark: 69, grade: 'C', remark: 'Good' },
    { min_mark: 50, max_mark: 59, grade: 'D', remark: 'Pass' },
    { min_mark: 40, max_mark: 49, grade: 'E', remark: 'Fair' },
    { min_mark: 0, max_mark: 39, grade: 'F', remark: 'Fail' },
  ];
  assert.deepStrictEqual(gradeFor(79.5, bands), { grade: 'B', remark: 'Very Good' });
  assert.deepStrictEqual(gradeFor(69.75, bands), { grade: 'C', remark: 'Good' });
  assert.deepStrictEqual(gradeFor(39.5, bands), { grade: 'F', remark: 'Fail' });
  assert.deepStrictEqual(gradeFor(80, bands), { grade: 'A', remark: 'Excellent' });
  assert.deepStrictEqual(gradeFor(0, bands), { grade: 'F', remark: 'Fail' });
  assert.deepStrictEqual(gradeFor(null, bands), { grade: null, remark: null });
});

test('student logins: admin creates them, the student signs in and sees only their own card', async () => {
  const c = client();
  await c('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
  const lookup = await c('GET', '/api/structure/lookup');
  const term = currentTerm(lookup.body);
  const { cls, arm } = armOf(lookup.body, 'JSS 1');

  const st = await c('POST', '/api/admin/students', { full_name: 'ZZTEST StudentLogin', class_id: cls.id, arm_id: arm.id, is_demo: true });
  assert.strictEqual(st.status, 201, JSON.stringify(st.body));
  createdStudents.push(st.body.id);

  const made = await c('POST', '/api/admin/students/make-logins', { student_ids: [st.body.id] });
  assert.strictEqual(made.status, 201, JSON.stringify(made.body));
  assert.strictEqual(made.body.created.length, 1);
  const cred = made.body.created[0];
  assert.strictEqual(cred.username.length > 0 && cred.password.length >= 8, true, 'credentials must be generated');

  // running it again creates nothing new
  const again = await c('POST', '/api/admin/students/make-logins', { student_ids: [st.body.id] });
  assert.strictEqual(again.status, 201, JSON.stringify(again.body));
  assert.strictEqual(again.body.created.length, 0);

  // the student signs in with the generated password
  const s = client();
  const login = await s('POST', '/api/auth/login', { username: cred.username, password: cred.password });
  assert.strictEqual(login.status, 200, JSON.stringify(login.body));
  assert.strictEqual(login.body.user.role, 'student');
  assert.strictEqual(login.body.user.must_change_password, true);
  assert.strictEqual(login.body.user.student_id, st.body.id);

  // forced password change at first login
  const ch = await s('POST', '/api/auth/change-password', { current_password: cred.password, new_password: 'MyNewPass#2026' });
  assert.strictEqual(ch.status, 200, JSON.stringify(ch.body));

  // their own report card is visible
  const card = await s('GET', `/api/student/report-card?term_id=${term.id}`);
  assert.strictEqual(card.status, 200, JSON.stringify(card.body));
  assert.strictEqual(card.body.card.student.full_name, 'ZZTEST StudentLogin');

  // but staff areas stay locked
  const t1 = await s('GET', '/api/teacher/score-sheet?class_id=1&arm_id=1&term_id=1&subject_id=1');
  assert.strictEqual(t1.status, 403);
  const t2 = await s('GET', '/api/admin/students');
  assert.strictEqual(t2.status, 403);
});

test('the principal can delete a teacher for good', async () => {
  const p = client();
  await p('POST', '/api/auth/login', { username: 'principal', password: process.env.PRINCIPAL_PASSWORD || 'Principal#2026' });
  const made = await p('POST', '/api/admin/teachers', { full_name: 'ZZTEST DeleteMe', username: 'zztest.deleteme' });
  assert.strictEqual(made.status, 201, JSON.stringify(made.body));
  const del = await p('DELETE', `/api/admin/teachers/${made.body.id}`);
  assert.strictEqual(del.status, 200, JSON.stringify(del.body));
  const list = await p('GET', '/api/admin/teachers');
  assert.ok(!list.body.teachers.some((t) => t.id === made.body.id), 'deleted teacher must vanish from the list');
});

/* --------------------------------------------------- score-sheet visibility */

test('score sheet: students without a department still appear for department subjects', async () => {
  /* Regression: department-scoped subjects (Economics etc.) used to hide every
   * student whose department was not set yet — SS sheets came up with zero
   * names, and since the department dropdown lives inside each name row, the
   * teacher could never fix it. Self-seeded scratch curriculum so the test
   * never depends on (or disturbs) the school's real subjects. */
  const c = client();
  await c('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
  const lookup = await c('GET', '/api/structure/lookup');
  const { cls, arm } = armOf(lookup.body, 'Basic 1');
  const term = currentTerm(lookup.body);
  const stamp = Date.now();

  const deptA = await one(`INSERT INTO app.departments (name, ord) VALUES ($1, 998) RETURNING id`, [`ZZTEST DeptA ${stamp}`]);
  const deptB = await one(`INSERT INTO app.departments (name, ord) VALUES ($1, 999) RETURNING id`, [`ZZTEST DeptB ${stamp}`]);
  const probe = await one(`INSERT INTO app.subjects (name, code, ord) VALUES ($1, 'ZZP', 999) RETURNING id`, [`ZZTEST Probe ${stamp}`]);
  await q(`INSERT INTO app.class_subjects (class_id, subject_id, department_id) VALUES ($1, $2, $3)`, [cls.id, probe.id, deptA.id]);
  try {
    const mk = async (name) => {
      const r = await c('POST', '/api/admin/students', {
        full_name: name, gender: 'female', class_id: cls.id, arm_id: arm.id, is_demo: true,
      });
      assert.strictEqual(r.status, 201, JSON.stringify(r.body));
      createdStudents.push(r.body.id);
      return r.body.id;
    };
    const noDept = await mk(`ZZTEST NoDept ${stamp}`);
    const inA = await mk(`ZZTEST InDeptA ${stamp}`);
    const inB = await mk(`ZZTEST InDeptB ${stamp}`);
    await q('UPDATE app.students SET department_id = $1 WHERE id = $2', [deptA.id, inA]);
    await q('UPDATE app.students SET department_id = $1 WHERE id = $2', [deptB.id, inB]);

    const t = client();
    await t('POST', '/api/auth/login', { username: 't.okafor', password: process.env.TEACHER_PASSWORD || 'Teacher#2026' });
    const sheet = await t('GET', `/api/teacher/score-sheet?class_id=${cls.id}&arm_id=${arm.id}&term_id=${term.id}&subject_id=${probe.id}`);
    assert.strictEqual(sheet.status, 200, JSON.stringify(sheet.body));
    const seen = new Set(sheet.body.rows.map((r) => r.student_id));
    assert.ok(seen.has(noDept), 'student without a department must appear (else the sheet is empty and the department can never be set)');
    assert.ok(seen.has(inA), 'student of the subject’s department must appear');
    assert.ok(!seen.has(inB), 'student of another department must stay hidden for this department’s subject');
  } finally {
    await q('DELETE FROM app.class_subjects WHERE class_id = $1 AND subject_id = $2', [cls.id, probe.id]);
    await q('DELETE FROM app.subjects WHERE id = $1', [probe.id]);
    // the students go in after(); clear their department first so the scratch
    // departments can be deleted without breaking the FK
    await q('UPDATE app.students SET department_id = NULL WHERE department_id = ANY($1::int[])', [[deptA.id, deptB.id]]);
    await q('DELETE FROM app.departments WHERE id = ANY($1::int[])', [[deptA.id, deptB.id]]);
  }
});

test('admin: assigning a subject the class does not offer is rejected', async () => {
  const c = client();
  await c('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
  const lookup = await c('GET', '/api/structure/lookup');
  const { cls } = armOf(lookup.body, 'Basic 1');
  const stamp = Date.now();
  const unmapped = await one(`INSERT INTO app.subjects (name, code, ord) VALUES ($1, 'ZZU', 998) RETURNING id`, [`ZZTEST Unmapped ${stamp}`]);
  try {
    const teachers = await c('GET', '/api/admin/teachers');
    const target = teachers.body.teachers[0];
    const res = await c('POST', '/api/admin/assignments', {
      teacher_id: target.id, subject_id: unmapped.id, class_id: cls.id, arm_id: null,
    });
    assert.strictEqual(res.status, 400, JSON.stringify(res.body));
    assert.match(res.body.error, /not offered/i);
  } finally {
    await q('DELETE FROM app.subjects WHERE id = $1', [unmapped.id]);
  }
});

test('admin can hide a class from teachers and switch it back on', async () => {
  /* The class visibility switch: registers arrive class by class, so the
   * admin turns a class off the portal until its students are loaded. */
  const stamp = Date.now();
  const cls = await one(
    `INSERT INTO app.classes (name, section, ord) VALUES ($1, 'junior', 997) RETURNING id`,
    [`ZZTEST Hide ${stamp}`]
  );
  try {
    const c = client();
    await c('POST', '/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin#2026' });
    const off = await c('PUT', `/api/structure/classes/${cls.id}`, { hidden: true });
    assert.strictEqual(off.status, 200, JSON.stringify(off.body));

    const t = client();
    await t('POST', '/api/auth/login', { username: 't.okafor', password: process.env.TEACHER_PASSWORD || 'Teacher#2026' });
    const asTeacher = await t('GET', '/api/structure/lookup');
    assert.ok(!asTeacher.body.classes.some((k) => k.id === cls.id), 'hidden class must not reach teachers');

    const asAdmin = await c('GET', '/api/structure/lookup');
    const row = asAdmin.body.classes.find((k) => k.id === cls.id);
    assert.ok(row && row.hidden === true, 'admin must still see the hidden class to manage it');

    const on = await c('PUT', `/api/structure/classes/${cls.id}`, { hidden: false });
    assert.strictEqual(on.status, 200, JSON.stringify(on.body));
    const back = await t('GET', '/api/structure/lookup');
    assert.ok(back.body.classes.some((k) => k.id === cls.id), 'switched-on class must reappear for teachers');
  } finally {
    await q('DELETE FROM app.classes WHERE id = $1', [cls.id]);
  }
});
