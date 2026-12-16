'use strict';

const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { many, one, q, tx } = require('../db');
const { requireAuth, requireRole, audit, hashPassword } = require('../lib/auth');
const { getSettings } = require('../lib/results');

const router = express.Router();
router.use(requireAuth, requireRole('super_admin', 'principal'));

/* ------------------------------------------------------------------ utils */

function parsePhoto(dataUrl) {
  if (dataUrl === null || dataUrl === '') return { clear: true };
  if (typeof dataUrl !== 'string') return { error: 'Photo must be an image' };
  const m = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return { error: 'Photo must be a PNG, JPG or WebP image' };
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 400 * 1024) return { error: 'Photo is too large (max 400 KB after resizing)' };
  const mime = m[1] === 'jpg' ? 'jpeg' : m[1];
  return { buf, mime };
}

async function admissionSeq(client) {
  // ACQ-2026-0001 — year of creation + running number within the table
  const year = new Date().getFullYear();
  const r = await client.query("SELECT count(*)::int AS n FROM app.students");
  let n = r.rows[0].n + 1;
  for (;;) {
    const candidate = `ACQ-${year}-${String(n).padStart(4, '0')}`;
    const exists = await client.query('SELECT 1 FROM app.students WHERE admission_no = $1', [candidate]);
    if (!exists.rowCount) return candidate;
    n += 1;
  }
}

/* --------------------------------------------------------------- overview */

router.get('/overview', async (req, res) => {
  try {
    const [students, teachers, classes, subjects, published, pending, session, term, recent, pins] = await Promise.all([
      one("SELECT count(*)::int AS n FROM app.students WHERE status = 'active'"),
      one("SELECT count(*)::int AS n FROM app.users WHERE role = 'teacher' AND active"),
      one('SELECT count(*)::int AS n FROM app.classes'),
      one('SELECT count(*)::int AS n FROM app.subjects'),
      one("SELECT count(*)::int AS n FROM app.result_approvals WHERE status = 'published'"),
      one("SELECT count(*)::int AS n FROM app.result_approvals WHERE status IN ('submitted','approved')"),
      one('SELECT id, name FROM app.sessions WHERE is_current LIMIT 1'),
      one(`SELECT t.id, t.number, t.opens_on, t.closes_on, t.next_resumption_on, s.name AS session_name
             FROM app.terms t JOIN app.sessions s ON s.id = t.session_id
            WHERE t.is_current LIMIT 1`),
      many(`SELECT at, actor, role, action, entity, entity_id FROM app.audit_log
             ORDER BY id DESC LIMIT 12`),
      one('SELECT count(*)::int AS n FROM app.result_pins WHERE active'),
    ]);
    res.json({
      ok: true,
      counts: {
        students: students.n, teachers: teachers.n, classes: classes.n, subjects: subjects.n,
        published: published.n, pending: pending.n, pins: pins.n,
      },
      current_session: session,
      current_term: term,
      recent: recent,
    });
  } catch (err) {
    console.error('overview:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load the dashboard' });
  }
});

/* --------------------------------------------------------------- students */

const STUDENT_COLS = `st.id, st.admission_no, st.full_name, st.dob, st.gender,
  st.guardian_name, st.guardian_phone, st.guardian_email, st.address, st.status,
  st.is_demo, (st.photo IS NOT NULL) AS has_photo,
  st.class_id, c.name AS class_name, st.arm_id, a.name AS arm_name,
  st.department_id,
  st.created_at, st.updated_at`;

router.get('/students', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
    const per = Math.min(100, Math.max(5, parseInt(req.query.per || '25', 10) || 25));
    const search = (req.query.search || '').trim();
    const classId = req.query.class_id ? parseInt(req.query.class_id, 10) : null;
    const armId = req.query.arm_id ? parseInt(req.query.arm_id, 10) : null;
    const status = (req.query.status || '').trim();

    const where = [];
    const args = [];
    if (search) {
      args.push(`%${search}%`);
      where.push(`(st.full_name ILIKE $${args.length} OR st.admission_no ILIKE $${args.length})`);
    }
    if (classId) { args.push(classId); where.push(`st.class_id = $${args.length}`); }
    if (armId) { args.push(armId); where.push(`st.arm_id = $${args.length}`); }
    if (status) { args.push(status); where.push(`st.status = $${args.length}`); }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const total = await one(`SELECT count(*)::int AS n FROM app.students st ${clause}`, args);
    args.push(per, (page - 1) * per);
    const rows = await many(
      `SELECT ${STUDENT_COLS}
         FROM app.students st
         JOIN app.classes c ON c.id = st.class_id
         JOIN app.arms a ON a.id = st.arm_id
        ${clause}
        ORDER BY st.full_name
        LIMIT $${args.length - 1} OFFSET $${args.length}`,
      args
    );
    res.json({ ok: true, total: total.n, page, per, students: rows });
  } catch (err) {
    console.error('students list:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load students' });
  }
});

router.get('/students/:id', async (req, res) => {
  try {
    const row = await one(
      `SELECT ${STUDENT_COLS}
         FROM app.students st
         JOIN app.classes c ON c.id = st.class_id
         JOIN app.arms a ON a.id = st.arm_id
        WHERE st.id = $1`,
      [req.params.id]
    );
    if (!row) return res.status(404).json({ ok: false, error: 'Student not found' });
    res.json({ ok: true, student: row });
  } catch (err) {
    console.error('student get:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load the student' });
  }
});

router.post('/students', async (req, res) => {
  try {
    const b = req.body || {};
    const fullName = String(b.full_name || '').trim();
    if (!fullName) return res.status(400).json({ ok: false, error: 'Full name is required' });
    const classId = parseInt(b.class_id, 10);
    const armId = parseInt(b.arm_id, 10);
    if (!classId || !armId) return res.status(400).json({ ok: false, error: 'Choose a class and arm' });
    const arm = await one('SELECT 1 FROM app.arms WHERE id = $1 AND class_id = $2', [armId, classId]);
    if (!arm) return res.status(400).json({ ok: false, error: 'That arm does not belong to the class' });

    const photo = b.photo ? parsePhoto(b.photo) : null;
    if (photo && photo.error) return res.status(400).json({ ok: false, error: photo.error });

    let deptId = null;
    if (b.department_id) {
      deptId = parseInt(b.department_id, 10);
      const dept = await one('SELECT 1 FROM app.departments WHERE id = $1', [deptId]);
      if (!dept) return res.status(400).json({ ok: false, error: 'Unknown department' });
    }

    const out = await tx(async (client) => {
      const admissionNo = String(b.admission_no || '').trim() || (await admissionSeq(client));
      const dup = await client.query('SELECT 1 FROM app.students WHERE admission_no = $1', [admissionNo]);
      if (dup.rowCount) throw Object.assign(new Error('That admission number already exists'), { status: 409 });
      const r = await client.query(
        `INSERT INTO app.students
           (admission_no, full_name, dob, gender, class_id, arm_id, guardian_name, guardian_phone,
            guardian_email, address, status, photo, photo_mime, is_demo, department_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         RETURNING id, admission_no`,
        [
          admissionNo, fullName, b.dob || null, b.gender || null, classId, armId,
          b.guardian_name || null, b.guardian_phone || null, b.guardian_email || null,
          b.address || null, b.status || 'active',
          photo && photo.buf ? photo.buf : null, photo && photo.buf ? photo.mime : null,
          Boolean(b.is_demo), deptId,
        ]
      );
      // enrolment record for the current session
      const cur = await client.query('SELECT id FROM app.sessions WHERE is_current LIMIT 1');
      if (cur.rowCount) {
        await client.query(
          `INSERT INTO app.enrollments (student_id, session_id, class_id, arm_id)
           VALUES ($1, $2, $3, $4) ON CONFLICT (student_id, session_id) DO NOTHING`,
          [r.rows[0].id, cur.rows[0].id, classId, armId]
        );
      }
      return r.rows[0];
    });
    audit(req, 'student_register', 'student', out.id, { admission_no: out.admission_no, full_name: fullName });
    res.status(201).json({ ok: true, id: out.id, admission_no: out.admission_no });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ ok: false, error: err.message });
    console.error('student create:', err.message);
    res.status(500).json({ ok: false, error: 'Could not register the student' });
  }
});

router.put('/students/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await one('SELECT id, class_id, arm_id FROM app.students WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ ok: false, error: 'Student not found' });
    const b = req.body || {};
    const fields = [];
    const args = [];
    const set = (col, val) => { args.push(val); fields.push(`${col} = $${args.length}`); };

    if (b.full_name !== undefined) {
      const name = String(b.full_name).trim();
      if (!name) return res.status(400).json({ ok: false, error: 'Full name cannot be blank' });
      set('full_name', name);
    }
    if (b.admission_no !== undefined) {
      const no = String(b.admission_no).trim().toUpperCase();
      if (!no) return res.status(400).json({ ok: false, error: 'Admission number cannot be blank' });
      const dup = await one('SELECT 1 FROM app.students WHERE admission_no = $1 AND id <> $2', [no, id]);
      if (dup) return res.status(409).json({ ok: false, error: 'That admission number already exists' });
      set('admission_no', no);
    }
    if (b.dob !== undefined) set('dob', b.dob || null);
    if (b.gender !== undefined) set('gender', b.gender || null);
    if (b.department_id !== undefined) {
      if (b.department_id) {
        const dept = await one('SELECT 1 FROM app.departments WHERE id = $1', [parseInt(b.department_id, 10)]);
        if (!dept) return res.status(400).json({ ok: false, error: 'Unknown department' });
        set('department_id', parseInt(b.department_id, 10));
      } else {
        set('department_id', null);
      }
    }
    if (b.class_id !== undefined || b.arm_id !== undefined) {
      const classId = parseInt(b.class_id ?? existing.class_id, 10);
      const armId = parseInt(b.arm_id ?? existing.arm_id, 10);
      const arm = await one('SELECT 1 FROM app.arms WHERE id = $1 AND class_id = $2', [armId, classId]);
      if (!arm) return res.status(400).json({ ok: false, error: 'That arm does not belong to the class' });
      set('class_id', classId); set('arm_id', armId);
      // keep the current session's enrolment in step
      const cur = await one('SELECT id FROM app.sessions WHERE is_current LIMIT 1');
      if (cur) {
        await q(
          `INSERT INTO app.enrollments (student_id, session_id, class_id, arm_id)
           VALUES ($1,$2,$3,$4)
           ON CONFLICT (student_id, session_id) DO UPDATE SET class_id = EXCLUDED.class_id, arm_id = EXCLUDED.arm_id`,
          [id, cur.id, classId, armId]
        );
      }
    }
    if (b.guardian_name !== undefined) set('guardian_name', b.guardian_name || null);
    if (b.guardian_phone !== undefined) set('guardian_phone', b.guardian_phone || null);
    if (b.guardian_email !== undefined) set('guardian_email', b.guardian_email || null);
    if (b.address !== undefined) set('address', b.address || null);
    if (b.status !== undefined) set('status', b.status);
    if (b.photo !== undefined) {
      const photo = parsePhoto(b.photo);
      if (photo.error) return res.status(400).json({ ok: false, error: photo.error });
      if (photo.clear) { fields.push('photo = NULL', 'photo_mime = NULL'); }
      else { set('photo', photo.buf); set('photo_mime', photo.mime); }
    }
    if (!fields.length) return res.json({ ok: true, changed: 0 });
    args.push(id);
    await q(`UPDATE app.students SET ${fields.join(', ')}, updated_at = now() WHERE id = $${args.length}`, args);
    // keep the login username in step with the admission number
    if (b.admission_no !== undefined) {
      const uname = String(b.admission_no).trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 30);
      if (uname) {
        await q(
          `UPDATE app.users SET username = $1
            WHERE student_id = $2
              AND NOT EXISTS (SELECT 1 FROM app.users u2 WHERE lower(u2.username) = lower($1) AND u2.student_id <> $2)`,
          [uname, id]
        );
      }
    }
    audit(req, 'student_update', 'student', id, { fields: Object.keys(b).filter((k) => k !== 'photo'), photo: b.photo !== undefined });
    res.json({ ok: true });
  } catch (err) {
    console.error('student update:', err.message);
    res.status(500).json({ ok: false, error: 'Could not update the student' });
  }
});

/* ------------------------------------------------- student logins (bulk)
   Give students their own username + password so they can sign in and see
   their own report card. Admin/principal only — no self-signup. The
   passwords are shown once so they can be copied out and handed over. */
router.post('/students/make-logins', async (req, res) => {
  try {
    const b = req.body || {};
    const classId = b.class_id ? parseInt(b.class_id, 10) : null;
    const ids = Array.isArray(b.student_ids) ? b.student_ids.map((x) => parseInt(x, 10)).filter(Boolean) : null;

    const rows = ids && ids.length
      ? await many(
          `SELECT id, full_name, admission_no FROM app.students
            WHERE id = ANY($1::int[]) AND NOT EXISTS (SELECT 1 FROM app.users u WHERE u.student_id = app.students.id)
            ORDER BY full_name`, [ids])
      : await many(
          `SELECT id, full_name, admission_no FROM app.students
            WHERE status = 'active' AND is_demo = FALSE
              AND ($1::int IS NULL OR class_id = $1)
              AND NOT EXISTS (SELECT 1 FROM app.users u WHERE u.student_id = app.students.id)
            ORDER BY full_name`, [classId]);

    const made = [];
    for (const st of rows) {
      // username starts from the admission number (or the name), made unique
      let base = String(st.admission_no || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 24);
      if (!base) base = String(st.full_name || '').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '').slice(0, 20) || `student${st.id}`;
      let username = base;
      for (let n = 2; n <= 9; n++) {
        const clash = await one('SELECT 1 FROM app.users WHERE lower(username) = lower($1)', [username]);
        if (!clash) break;
        username = `${base}${n}`;
      }
      const password = 'Acq-' + crypto.randomBytes(3).toString('hex');
      const hash = await hashPassword(password);
      const row = await one(
        `INSERT INTO app.users (role, username, full_name, student_id, password_hash, must_change_password)
         VALUES ('student', $1, $2, $3, $4, TRUE) RETURNING id`,
        [username, st.full_name, st.id, hash]
      );
      made.push({ student_id: st.id, full_name: st.full_name, username, password });
    }
    audit(req, 'student_logins_create', 'users', classId || (ids ? ids.length : 'all'), { count: made.length });
    res.status(201).json({ ok: true, created: made });
  } catch (err) {
    console.error('make-logins:', err.message);
    res.status(500).json({ ok: false, error: 'Could not create the student logins' });
  }
});

/* -------------------------------------------------- student login reset */

/**
 * Issue a fresh one-time password for a student's login — the recovery path
 * for "I created the logins but didn't copy the passwords". Creates the login
 * if the student doesn't have one yet; either way the password is returned
 * ONCE and must be handed over immediately (only the hash is stored).
 */
router.post('/students/:id/reset-login', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const st = await one('SELECT id, full_name, admission_no FROM app.students WHERE id = $1', [id]);
    if (!st) return res.status(404).json({ ok: false, error: 'Student not found' });

    const password = 'Acq-' + crypto.randomBytes(3).toString('hex');
    const hash = await hashPassword(password);
    const existing = await one('SELECT id, username FROM app.users WHERE student_id = $1', [id]);

    let username;
    let userId;
    if (existing) {
      username = existing.username;
      userId = existing.id;
      await one('UPDATE app.users SET password_hash = $1, must_change_password = TRUE, active = TRUE WHERE id = $2 RETURNING id', [hash, existing.id]);
    } else {
      // same username rules as make-logins
      let base = String(st.admission_no || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 24);
      if (!base) base = String(st.full_name || '').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '').slice(0, 20) || `student${st.id}`;
      username = base;
      for (let n = 2; n <= 9; n++) {
        const clash = await one('SELECT 1 FROM app.users WHERE lower(username) = lower($1)', [username]);
        if (!clash) break;
        username = `${base}${n}`;
      }
      const row = await one(
        `INSERT INTO app.users (role, username, full_name, student_id, password_hash, must_change_password)
         VALUES ('student', $1, $2, $3, $4, TRUE) RETURNING id`,
        [username, st.full_name, st.id, hash]
      );
      userId = row.id;
    }
    audit(req, 'student_login_reset', 'users', userId, { username });
    res.json({ ok: true, username, password });
  } catch (err) {
    console.error('student reset-login:', err.message);
    res.status(500).json({ ok: false, error: 'Could not reset the student login' });
  }
});

/* ---------------------------------------------------------- student photo */

router.get('/students/:id/photo', async (req, res) => {
  try {
    const row = await one('SELECT photo, photo_mime FROM app.students WHERE id = $1', [req.params.id]);
    if (!row || !row.photo) return res.status(404).json({ ok: false, error: 'No photo' });
    res.setHeader('Content-Type', row.photo_mime || 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(row.photo);
  } catch (err) {
    console.error('student photo:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load the photo' });
  }
});

/* ------------------------------------------------------------ bulk import */

router.post('/students/import', async (req, res) => {
  try {
    const rows = Array.isArray(req.body && req.body.rows) ? req.body.rows : [];
    if (!rows.length) return res.status(400).json({ ok: false, error: 'No rows to import' });
    if (rows.length > 500) return res.status(400).json({ ok: false, error: 'Import at most 500 students at a time' });

    const classes = await many(
      `SELECT c.id AS class_id, c.name AS class_name, a.id AS arm_id, a.name AS arm_name
         FROM app.classes c JOIN app.arms a ON a.class_id = c.id`
    );
    const lookup = new Map(classes.map((c) => [`${c.class_name.toLowerCase()}|${c.arm_name.toLowerCase()}`, c]));

    const report = { inserted: 0, skipped: [], errors: [] };
    const cur = await one('SELECT id FROM app.sessions WHERE is_current LIMIT 1');

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i] || {};
      const line = i + 2; // header is line 1
      const name = String(row.full_name || '').trim();
      if (!name) { report.errors.push({ line, error: 'Full name is blank' }); continue; }
      const key = `${String(row.class || '').trim().toLowerCase()}|${String(row.arm || 'A').trim().toLowerCase()}`;
      const cls = lookup.get(key);
      if (!cls) { report.errors.push({ line, error: `Unknown class/arm "${row.class} ${row.arm || ''}"` }); continue; }

      try {
        await tx(async (client) => {
          let admissionNo = String(row.admission_no || '').trim();
          if (!admissionNo) admissionNo = await admissionSeq(client);
          const dup = await client.query('SELECT 1 FROM app.students WHERE admission_no = $1', [admissionNo]);
          if (dup.rowCount) throw new Error(`Admission number ${admissionNo} already exists`);
          const r = await client.query(
            `INSERT INTO app.students (admission_no, full_name, dob, gender, guardian_name, guardian_phone, class_id, arm_id, is_demo)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
            [
              admissionNo, name,
              row.dob ? String(row.dob).slice(0, 10) : null,
              ['male', 'female'].includes(String(row.gender || '').toLowerCase()) ? String(row.gender).toLowerCase() : null,
              row.guardian_name || null, row.guardian_phone || null,
              cls.class_id, cls.arm_id, false,
            ]
          );
          if (cur) {
            await client.query(
              `INSERT INTO app.enrollments (student_id, session_id, class_id, arm_id)
               VALUES ($1,$2,$3,$4) ON CONFLICT (student_id, session_id) DO NOTHING`,
              [r.rows[0].id, cur.id, cls.class_id, cls.arm_id]
            );
          }
        });
        report.inserted += 1;
      } catch (err) {
        report.errors.push({ line, error: err.message });
      }
    }
    audit(req, 'student_import', 'student', null, { inserted: report.inserted, errors: report.errors.length });
    res.json({ ok: true, ...report });
  } catch (err) {
    console.error('student import:', err.message);
    res.status(500).json({ ok: false, error: 'Could not import the list' });
  }
});

/* ---------------------------------------------------------------- teachers */

router.get('/teachers', async (req, res) => {
  try {
    const rows = await many(
      `SELECT u.id, u.username, u.full_name, u.role, u.email, u.phone, u.staff_no, u.active, u.last_login_at, u.created_at,
              (SELECT count(*)::int FROM app.teacher_assignments ta WHERE ta.teacher_id = u.id) AS assignments
         FROM app.users u WHERE u.role IN ('teacher','principal') ORDER BY u.full_name`
    );
    res.json({ ok: true, teachers: rows });
  } catch (err) {
    console.error('teachers:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load teachers' });
  }
});

router.post('/teachers', async (req, res) => {
  try {
    const b = req.body || {};
    const fullName = String(b.full_name || '').trim();
    const username = String(b.username || '').trim().toLowerCase();
    if (!fullName || !username) return res.status(400).json({ ok: false, error: 'Name and username are required' });
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) return res.status(400).json({ ok: false, error: 'Username: 3–30 letters, numbers, dots or dashes' });
    const password = String(b.password || '').trim() || crypto.randomBytes(4).toString('hex');
    if (password.length < 8) return res.status(400).json({ ok: false, error: 'Password must be at least 8 characters' });
    const exists = await one('SELECT 1 FROM app.users WHERE lower(username) = lower($1)', [username]);
    if (exists) return res.status(409).json({ ok: false, error: 'That username is taken' });
    /* Admin can create teachers AND a principal from the same form — but
     * never another super_admin: that role stays with the one owner account. */
    const role = b.role === 'principal' ? 'principal' : 'teacher';
    const hash = await hashPassword(password);
    const row = await one(
      `INSERT INTO app.users (role, username, full_name, email, phone, staff_no, password_hash, must_change_password)
       VALUES ($7, $1, $2, $3, $4, $5, $6, TRUE) RETURNING id`,
      [username, fullName, b.email || null, b.phone || null, b.staff_no || null, hash, role]
    );
    audit(req, 'teacher_create', 'user', row.id, { username });
    res.status(201).json({ ok: true, id: row.id, username, initial_password: b.password ? undefined : password });
  } catch (err) {
    console.error('teacher create:', err.message);
    res.status(500).json({ ok: false, error: 'Could not create the teacher account' });
  }
});

router.put('/teachers/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const b = req.body || {};
    const fields = [];
    const args = [];
    const set = (col, val) => { args.push(val); fields.push(`${col} = $${args.length}`); };
    if (b.full_name !== undefined) set('full_name', String(b.full_name).trim());
    if (b.email !== undefined) set('email', b.email || null);
    if (b.phone !== undefined) set('phone', b.phone || null);
    if (b.staff_no !== undefined) set('staff_no', b.staff_no || null);
    if (b.active !== undefined) set('active', Boolean(b.active));
    let generated = null;
    if (b.reset_password) {
      generated = crypto.randomBytes(4).toString('hex');
      set('password_hash', await hashPassword(generated));
      fields.push('must_change_password = TRUE');
    }
    if (b.password) {
      if (String(b.password).length < 8) return res.status(400).json({ ok: false, error: 'Password must be at least 8 characters' });
      set('password_hash', await hashPassword(String(b.password)));
      fields.push('must_change_password = TRUE');
    }
    if (!fields.length) return res.json({ ok: true });
    args.push(id);
    await q(`UPDATE app.users SET ${fields.join(', ')} WHERE id = $${args.length} AND role = 'teacher'`, args);
    audit(req, 'teacher_update', 'user', id, { password_reset: Boolean(b.password || b.reset_password) });
    res.json({ ok: true, initial_password: generated || undefined });
  } catch (err) {
    console.error('teacher update:', err.message);
    res.status(500).json({ ok: false, error: 'Could not update the teacher' });
  }
});

router.delete('/teachers/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    // really remove the account; the teacher's scores and history stay (their
    // "entered by" pointer simply clears)
    const gone = await q("DELETE FROM app.users WHERE id = $1 AND role = 'teacher'", [id]);
    if (!gone.rowCount) return res.status(404).json({ ok: false, error: 'Teacher not found' });
    audit(req, 'teacher_delete', 'user', id);
    res.json({ ok: true });
  } catch (err) {
    console.error('teacher deactivate:', err.message);
    res.status(500).json({ ok: false, error: 'Could not deactivate the teacher' });
  }
});

/* ----------------------------------------------------- teacher assignments */

router.get('/assignments', async (req, res) => {
  try {
    const sessionId = req.query.session_id ? parseInt(req.query.session_id, 10) : null;
    const rows = await many(
      `SELECT ta.id, ta.teacher_id, u.full_name AS teacher_name, ta.subject_id, s.name AS subject_name,
              ta.class_id, c.name AS class_name, ta.arm_id, a.name AS arm_name, ta.session_id
         FROM app.teacher_assignments ta
         JOIN app.users u ON u.id = ta.teacher_id
         JOIN app.subjects s ON s.id = ta.subject_id
         JOIN app.classes c ON c.id = ta.class_id
         LEFT JOIN app.arms a ON a.id = ta.arm_id
        WHERE ($1::int IS NULL OR ta.session_id = $1)
        ORDER BY u.full_name, c.ord, s.ord`,
      [sessionId]
    );
    res.json({ ok: true, assignments: rows });
  } catch (err) {
    console.error('assignments:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load assignments' });
  }
});

router.post('/assignments', async (req, res) => {
  try {
    const b = req.body || {};
    const teacherId = parseInt(b.teacher_id, 10);
    const subjectId = parseInt(b.subject_id, 10);
    const classId = parseInt(b.class_id, 10);
    const armId = b.arm_id ? parseInt(b.arm_id, 10) : null;
    let sessionId = b.session_id ? parseInt(b.session_id, 10) : null;
    if (!teacherId || !subjectId || !classId) return res.status(400).json({ ok: false, error: 'Teacher, subject and class are required' });
    if (!sessionId) {
      const cur = await one('SELECT id FROM app.sessions WHERE is_current LIMIT 1');
      sessionId = cur ? cur.id : null;
    }
    if (!sessionId) return res.status(400).json({ ok: false, error: 'No current session' });
    const belongs = await one('SELECT 1 FROM app.class_subjects WHERE class_id = $1 AND subject_id = $2', [classId, subjectId]);
    if (!belongs) return res.status(400).json({ ok: false, error: 'That subject is not offered in that class' });
    await q(
      `INSERT INTO app.teacher_assignments (teacher_id, subject_id, class_id, arm_id, session_id)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT DO NOTHING`,
      [teacherId, subjectId, classId, armId, sessionId]
    );
    audit(req, 'assignment_add', 'teacher_assignment', null, { teacherId, subjectId, classId, armId });
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error('assignment add:', err.message);
    res.status(500).json({ ok: false, error: 'Could not assign the subject' });
  }
});

router.delete('/assignments/:id', async (req, res) => {
  try {
    await q('DELETE FROM app.teacher_assignments WHERE id = $1', [req.params.id]);
    audit(req, 'assignment_remove', 'teacher_assignment', req.params.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('assignment remove:', err.message);
    res.status(500).json({ ok: false, error: 'Could not remove the assignment' });
  }
});

/* --------------------------------------------------------- form teachers */

router.get('/form-teachers', async (req, res) => {
  try {
    const sessionId = parseInt(req.query.session_id, 10) || null;
    const rows = await many(
      `SELECT ft.session_id, ft.class_id, c.name AS class_name, ft.arm_id, a.name AS arm_name,
              ft.teacher_id, u.full_name AS teacher_name
         FROM app.form_teachers ft
         JOIN app.classes c ON c.id = ft.class_id
         JOIN app.arms a ON a.id = ft.arm_id
         JOIN app.users u ON u.id = ft.teacher_id
        WHERE ($1::int IS NULL OR ft.session_id = $1)
        ORDER BY c.ord, a.name`,
      [sessionId]
    );
    res.json({ ok: true, form_teachers: rows });
  } catch (err) {
    console.error('form teachers list:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load form teachers' });
  }
});

router.post('/form-teachers', async (req, res) => {
  try {
    const classId = parseInt((req.body || {}).class_id, 10);
    const armId = parseInt((req.body || {}).arm_id, 10);
    const teacherId = parseInt((req.body || {}).teacher_id, 10);
    if (!classId || !armId || !teacherId) return res.status(400).json({ ok: false, error: 'Class, arm and teacher are required' });
    let sessionId = parseInt((req.body || {}).session_id, 10) || null;
    if (!sessionId) {
      const cur = await one('SELECT id FROM app.sessions WHERE is_current LIMIT 1');
      sessionId = cur ? cur.id : null;
    }
    if (!sessionId) return res.status(400).json({ ok: false, error: 'No current session' });
    const teacher = await one("SELECT 1 FROM app.users WHERE id = $1 AND role = 'teacher' AND active", [teacherId]);
    if (!teacher) return res.status(400).json({ ok: false, error: 'That teacher does not exist' });
    const arm = await one('SELECT 1 FROM app.arms WHERE id = $1 AND class_id = $2', [armId, classId]);
    if (!arm) return res.status(400).json({ ok: false, error: 'That arm does not belong to the class' });
    await q(
      `INSERT INTO app.form_teachers (session_id, class_id, arm_id, teacher_id)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (session_id, class_id, arm_id) DO UPDATE SET teacher_id = EXCLUDED.teacher_id`,
      [sessionId, classId, armId, teacherId]
    );
    audit(req, 'form_teacher_set', 'class_arm', `${classId}:${armId}`, { teacher_id: teacherId, session_id: sessionId });
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error('form teacher set:', err.message);
    res.status(500).json({ ok: false, error: 'Could not set the form teacher' });
  }
});

router.delete('/form-teachers/:classId/:armId', async (req, res) => {
  try {
    const classId = parseInt(req.params.classId, 10);
    const armId = parseInt(req.params.armId, 10);
    const sessionId = parseInt(req.query.session_id, 10) || null;
    const r = await q(
      'DELETE FROM app.form_teachers WHERE class_id = $1 AND arm_id = $2 AND ($3::int IS NULL OR session_id = $3)',
      [classId, armId, sessionId]
    );
    audit(req, 'form_teacher_clear', 'class_arm', `${classId}:${armId}`);
    res.json({ ok: true, removed: r.rowCount });
  } catch (err) {
    console.error('form teacher clear:', err.message);
    res.status(500).json({ ok: false, error: 'Could not clear the form teacher' });
  }
});

module.exports = router;
