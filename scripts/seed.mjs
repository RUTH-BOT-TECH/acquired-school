// Seeds the school with: staff accounts, fictional demo students, scores,
// attendance, behaviour ratings and comments for the current term.
//
// All demonstration students are marked is_demo = TRUE and use clearly
// fictional names. Usage:
//   DATABASE_URL=… ADMIN_PASSWORD=… SEED_DEMO=1 node scripts/seed.mjs
//
// Rows are inserted in batched multi-row statements: one round-trip per query
// instead of one per row. Over a remote pooler (Supabase) the per-row version
// took many minutes and got cut off mid-way.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL is not set'); process.exit(1); }
const client = new pg.Client({ connectionString: url, ssl: /localhost|127/.test(url) ? false : { rejectUnauthorized: false } });
await client.connect();

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
const hash = (p) => bcrypt.hash(p, 11);
const pinHash = (pin) => crypto.createHash('sha256').update(`aec-pin:${pin}`).digest('hex');

/** Same format as server/routes/pins.js makePin(): XXXX-XXXX-XXXX, no 0/O/1/I/L. */
function makePin() {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = crypto.randomBytes(12);
  for (let i = 0; i < 12; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return `${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8, 12)}`;
}

/**
 * Insert many rows in as few statements as possible.
 * `rows` is an array of arrays matching `cols`. Returns RETURNING rows if asked.
 */
async function bulk(table, cols, rows, { conflict = 'ON CONFLICT DO NOTHING', returning = null } = {}) {
  const out = [];
  const perChunk = Math.max(1, Math.floor(30000 / cols.length));
  for (let i = 0; i < rows.length; i += perChunk) {
    const chunk = rows.slice(i, i + perChunk);
    const params = [];
    const tuples = chunk.map((row) => {
      const marks = row.map((v) => { params.push(v); return `$${params.length}`; });
      return `(${marks.join(',')})`;
    });
    const sql = `INSERT INTO app.${table} (${cols.join(',')}) VALUES ${tuples.join(',')} ${conflict}` +
      (returning ? ` RETURNING ${returning}` : '');
    const r = await client.query(sql, params);
    if (returning) out.push(...r.rows);
  }
  return returning ? out : rows.length;
}

// ------------------------------------------------------------------ staff --
async function ensureUser(role, username, full_name, password, extra = {}) {
  const exists = await client.query('SELECT id FROM app.users WHERE lower(username) = lower($1)', [username]);
  if (exists.rowCount) return { id: exists.rows[0].id, created: false };
  const r = await client.query(
    `INSERT INTO app.users (role, username, full_name, email, phone, staff_no, password_hash, must_change_password)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [role, username, full_name, extra.email || null, extra.phone || null, extra.staff_no || null, await hash(password), role !== 'super_admin']
  );
  return { id: r.rows[0].id, created: true };
}

const admin = await ensureUser('super_admin', 'admin', 'School Administrator', ADMIN_PASSWORD, { email: 'admin@acquirededucationalconsult.com' });
const principal = await ensureUser('principal', 'principal', 'Mrs. F. Adeyemi', process.env.PRINCIPAL_PASSWORD || 'Principal#2026', { email: 'principal@acquirededucationalconsult.com' });
const t1 = await ensureUser('teacher', 't.okafor', 'Mr. Emeka Okafor', process.env.TEACHER_PASSWORD || 'Teacher#2026', { staff_no: 'AEC/T/001' });
const t2 = await ensureUser('teacher', 't.bello', 'Mrs. Amina Bello', process.env.TEACHER_PASSWORD || 'Teacher#2026', { staff_no: 'AEC/T/002' });

console.log('staff:', { admin: admin.created, principal: principal.created, teachers: [t1.created, t2.created] });
if (admin.created) console.log(`\n  >>> SUPER ADMIN  username: admin   password: ${ADMIN_PASSWORD}\n`);

const cur = (await client.query('SELECT t.id AS term_id, t.number, t.session_id, s.name AS session_name FROM app.terms t JOIN app.sessions s ON s.id = t.session_id WHERE t.is_current LIMIT 1')).rows[0];
if (!cur) { console.error('No current term — run migrations first'); process.exit(1); }

// -------------------------------------------------------------- demo data --
if (process.env.SEED_DEMO === '1') {
  const already = await client.query('SELECT count(*)::int AS n FROM app.students WHERE is_demo');
  if (already.rows[0].n > 0) {
    console.log('demo students already seeded — skipping demo data');
  } else {
    // deterministic RNG so a re-seed gives the same school
    let seed = 20261214;
    const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    const between = (a, b) => Math.round(a + rand() * (b - a));

    const FEMALE = ['Adaeze', 'Chiamaka', 'Folake', 'Aisha', 'Ngozi', 'Temilade', 'Zainab', 'Ifeoma', 'Kemi', 'Blessing', 'Halima', 'Oluwaseun', 'Amara', 'Rukayat', 'Ebube'];
    const MALE = ['Chidera', 'Tobiloba', 'Ibrahim', 'Emmanuel', 'Samuel', 'Adebayo', 'Kelechi', 'Musa', 'Daniel', 'Olumide', 'Farouk', 'Chukwuemeka', 'Tunde', 'Sodiq', 'Ifeanyi'];
    const SURNAMES = ['Adeyemi', 'Okonkwo', 'Balogun', 'Ibrahim', 'Eze', 'Ogunleye', 'Bello', 'Nwosu', 'Adebisi', 'Yusuf', 'Chukwu', 'Oladipo', 'Mohammed', 'Uche', 'Lawal', 'Obi', 'Salami', 'Nnamdi', 'Ajayi', 'Danjuma'];

    const classes = (await client.query('SELECT c.id, c.name, c.section, c.ord, a.id AS arm_id, a.name AS arm_name FROM app.classes c JOIN app.arms a ON a.class_id = c.id ORDER BY c.ord')).rows;
    // demo students in a spread of classes (both primary and secondary)
    const targetClasses = classes.filter((c) => ['Basic 2', 'Basic 5', 'JSS 1', 'JSS 3', 'SS 1', 'SS 2'].includes(c.name));

    // ---- 1) students (one statement, ids come back)
    const studentRows = [];
    let n = 0;
    for (const cls of targetClasses) {
      const count = cls.name.startsWith('SS') || cls.name.startsWith('JSS') ? 12 : 10;
      for (let i = 0; i < count; i += 1) {
        n += 1;
        const gender = rand() < 0.5 ? 'female' : 'male';
        const first = gender === 'female' ? pick(FEMALE) : pick(MALE);
        const last = pick(SURNAMES);
        const full_name = `${first} ${last}`;
        const year = cls.section === 'primary' ? (cls.ord <= 3 ? 2019 : 2016) : (cls.name === 'JSS 1' ? 2014 : cls.name === 'JSS 3' ? 2012 : cls.name === 'SS 1' ? 2011 : 2010);
        const dob = `${year}-${String(between(1, 12)).padStart(2, '0')}-${String(between(1, 28)).padStart(2, '0')}`;
        const admission_no = `ACQ-2026-${String(1000 + n).slice(-4)}D`;
        const gname = `${pick(['Mr.', 'Mrs.', 'Mr.', 'Mrs.'])} ${last}`;
        const gphone = `080${between(3, 9)}${between(10000000, 99999999)}`.slice(0, 11);
        studentRows.push([admission_no, full_name, dob, gender, cls.id, cls.arm_id, gname, gphone, 'active', true, cls.name]);
      }
    }
    const inserted = await bulk(
      'students',
      ['admission_no', 'full_name', 'dob', 'gender', 'class_id', 'arm_id', 'guardian_name', 'guardian_phone', 'status', 'is_demo'],
      studentRows.map((r) => r.slice(0, 10)),
      { returning: 'id, admission_no' }
    );
    const idByAdm = new Map(inserted.map((r) => [r.admission_no, r.id]));
    const students = studentRows.map((r) => ({ id: idByAdm.get(r[0]), cls: targetClasses.find((c) => c.name === r[10]) }));
    console.log(`demo students: ${students.length}`);

    // ---- 2) enrolments
    await bulk(
      'enrollments', ['student_id', 'session_id', 'class_id', 'arm_id'],
      students.map((s) => [s.id, cur.session_id, s.cls.id, s.cls.arm_id])
    );

    // ---- 3) scores for every class-subject in each demo class
    const csRows = (await client.query(
      'SELECT class_id, array_agg(subject_id) AS subs FROM app.class_subjects GROUP BY class_id'
    )).rows;
    const subjectsByClass = new Map(csRows.map((r) => [r.class_id, r.subs]));

    const scoreRows = [];
    const attendanceRows = [];
    const behaviourRows = [];
    const items = (await client.query('SELECT id, domain FROM app.rating_items ORDER BY id')).rows;

    for (const st of students) {
      const ability = 0.45 + rand() * 0.5; // 45%..95%
      for (const sid of subjectsByClass.get(st.cls.id) || []) {
        const jitter = () => Math.min(1, Math.max(0, ability + (rand() - 0.5) * 0.3));
        const ca1 = Math.round(20 * jitter() * 2) / 2;
        const ca2 = Math.round(20 * jitter() * 2) / 2;
        const exam = Math.round(60 * jitter() * 2) / 2;
        scoreRows.push([st.id, sid, cur.term_id, ca1, ca2, exam]);
      }
      // attendance: last 24 weekdays up to close, ~92% present
      for (let d = 0; d < 24; d += 1) {
        const day = new Date(Date.UTC(2026, 10, 23) - d * 86400000);
        if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue;
        const roll = rand();
        const status = roll < 0.88 ? 'present' : roll < 0.94 ? 'late' : roll < 0.98 ? 'absent' : 'excused';
        attendanceRows.push([st.id, cur.term_id, day.toISOString().slice(0, 10), status]);
      }
      // behaviour ratings
      for (const it of items) {
        const rating = Math.min(5, Math.max(1, Math.round(between(2, 5) * (0.6 + ability * 0.5))));
        behaviourRows.push([st.id, cur.term_id, it.domain, it.id, rating]);
      }
    }

    await bulk(
      'scores', ['student_id', 'subject_id', 'term_id', 'ca1', 'ca2', 'exam'], scoreRows,
      { conflict: 'ON CONFLICT (student_id, subject_id, term_id) DO NOTHING' }
    );
    console.log(`demo scores: ${scoreRows.length}`);

    await bulk('attendance', ['student_id', 'term_id', 'day', 'status'], attendanceRows);
    await bulk('behaviour', ['student_id', 'term_id', 'domain', 'item_id', 'rating'], behaviourRows);

    // ---- 4) approval workflow: JSS 1 → published; SS 1 → approved; others → submitted
    const comments = [
      'A steady term of good work. Keep it up.',
      'Improved considerably this term — well done.',
      'Hardworking and respectful. More effort in Mathematics.',
      'A promising result. Aim higher next term.',
    ];
    const pcomments = [
      'A good result. The school is proud of your progress.',
      'Keep working hard — you can do even better.',
      'Excellent effort. Stay focused.',
    ];
    const approvalRows = [];
    for (const st of students) {
      const status = st.cls.name === 'JSS 1' ? 'published' : st.cls.name === 'SS 1' ? 'approved' : 'submitted';
      const comment = status === 'submitted' ? null : pick(comments);
      const pcomment = status === 'submitted' ? null : pick(pcomments);
      approvalRows.push([
        st.id, cur.term_id, status, comment, pcomment, t1.id,
        status === 'submitted' ? null : principal.id,
        status === 'published' ? admin.id : null,
      ]);
    }
    // submitted_at now(); reviewed_at when reviewed; published_at when published
    const perChunk = 500;
    for (let i = 0; i < approvalRows.length; i += perChunk) {
      const chunk = approvalRows.slice(i, i + perChunk);
      const params = [];
      const tuples = chunk.map((r) => {
        const marks = r.map((v) => { params.push(v); return `$${params.length}`; });
        return `(${marks.join(',')}, now(), CASE WHEN ${marks[2]} <> 'submitted' THEN now() END, CASE WHEN ${marks[2]} = 'published' THEN now() END)`;
      });
      await client.query(
        `INSERT INTO app.result_approvals (student_id, term_id, status, teacher_comment, principal_comment,
           submitted_by, reviewed_by, published_by, submitted_at, reviewed_at, published_at)
         VALUES ${tuples.join(',')}
         ON CONFLICT (student_id, term_id) DO NOTHING`,
        params
      );
    }
    console.log('demo workflow: JSS 1 published · SS 1 approved · others submitted');

    // ---- 5) result PINs for the published class (JSS 1) — printed once below
    const jss1 = students.filter((s) => s.cls.name === 'JSS 1');
    console.log('\n  Demo result PINs (for checking published results):');
    const pinRows = [];
    for (const st of jss1.slice(0, 3)) {
      const pin = makePin();
      const adm = (await client.query('SELECT admission_no, full_name FROM app.students WHERE id = $1', [st.id])).rows[0];
      pinRows.push([pinHash(pin), st.id, cur.session_id, cur.term_id, 'DEMO', admin.id]);
      console.log(`    ${adm.admission_no}  ${adm.full_name}  →  PIN ${pin}`);
    }
    await bulk('result_pins', ['pin_hash', 'student_id', 'session_id', 'term_id', 'batch', 'created_by'], pinRows);
  }
}

// ----------------------------------------------- teacher demo assignments --
const curSession = cur.session_id;
async function assign(teacherId, subjectName, className, armName = null) {
  const subj = (await client.query('SELECT id FROM app.subjects WHERE name = $1', [subjectName])).rows[0];
  const cls = (await client.query('SELECT id FROM app.classes WHERE name = $1', [className])).rows[0];
  if (!subj || !cls) return;
  const arm = armName ? (await client.query('SELECT id FROM app.arms WHERE class_id = $1 AND name = $2', [cls.id, armName])).rows[0] : null;
  await client.query(
    `INSERT INTO app.teacher_assignments (teacher_id, subject_id, class_id, arm_id, session_id)
     VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
    [teacherId, subj.id, cls.id, arm ? arm.id : null, curSession]
  );
}
await assign(t1.id, 'Mathematics', 'JSS 1');
await assign(t1.id, 'Mathematics', 'SS 1');
await assign(t2.id, 'English Language', 'JSS 1');
await assign(t2.id, 'English Language', 'Basic 5');
// Mr Okafor is form teacher of JSS 1 A; Mrs Bello of SS 1 A
for (const [tid, clsName] of [[t1.id, 'JSS 1'], [t2.id, 'SS 1']]) {
  const cls = (await client.query('SELECT id FROM app.classes WHERE name = $1', [clsName])).rows[0];
  const arm = (await client.query("SELECT id FROM app.arms WHERE class_id = $1 AND name = 'A'", [cls.id])).rows[0];
  await client.query(
    `INSERT INTO app.form_teachers (session_id, class_id, arm_id, teacher_id) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
    [curSession, cls.id, arm.id, tid]
  );
}
console.log('assignments: t.okafor → Maths (JSS 1, SS 1) · t.bello → English (JSS 1, Basic 5) · form teachers set');
console.log('\nSeeded. Sign in at /login');
await client.end();
