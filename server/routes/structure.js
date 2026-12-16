'use strict';

const express = require('express');
const { many, one, q } = require('../db');
const { requireAuth, requireRole, audit } = require('../lib/auth');

/**
 * Structure endpoints: classes, arms, subjects, class-subject mapping,
 * sessions, terms, grading scales, rating items, settings.
 * Reading is open to any signed-in staff member; writing is admin-only.
 */
const router = express.Router();
router.use(requireAuth, requireRole('super_admin', 'principal', 'teacher'));

/* ----------------------------------------------------------- public reads */

router.get('/lookup', requireAuth, async (req, res) => {
  try {
    const [classes, arms, subjects, sessions, terms, bands, ratingItems, settings, departments] = await Promise.all([
      many('SELECT id, name, section, ord, hidden FROM app.classes ORDER BY ord'),
      many('SELECT id, class_id, name FROM app.arms ORDER BY class_id, name'),
      many('SELECT id, name, code, ord FROM app.subjects ORDER BY ord, name'),
      many('SELECT id, name, starts_on, ends_on, is_current, archived FROM app.sessions ORDER BY name DESC'),
      many(`SELECT t.id, t.session_id, t.number, t.opens_on, t.closes_on, t.next_resumption_on, t.is_current
              FROM app.terms t ORDER BY t.session_id, t.number`),
      many(`SELECT b.min_mark, b.max_mark, b.grade, b.remark
              FROM app.grade_bands b JOIN app.grading_scales g ON g.id = b.scale_id AND g.is_default
             ORDER BY b.min_mark DESC`),
      many('SELECT id, domain, item, ord FROM app.rating_items ORDER BY domain, ord'),
      many('SELECT key, value FROM app.settings'),
      many('SELECT id, name, ord FROM app.departments ORDER BY ord'),
    ]);
    const settingsMap = {};
    for (const r of settings) settingsMap[r.key] = r.value;
    // Teachers only see classes the admin has switched on; admins see every
    // class (with its hidden flag) so they can manage the switch.
    const isAdmin = req.user.role === 'super_admin' || req.user.role === 'principal';
    res.json({
      ok: true,
      classes: isAdmin ? classes : classes.filter((c) => !c.hidden),
      arms, subjects, sessions, terms, bands,
      rating_items: ratingItems, settings: settingsMap, departments,
    });
  } catch (err) {
    console.error('lookup:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load school structure' });
  }
});

router.get('/class-subjects', requireAuth, async (req, res) => {
  try {
    const rows = await many(
      `SELECT cs.class_id, cs.subject_id, cs.department_id FROM app.class_subjects cs`
    );
    res.json({ ok: true, pairs: rows });
  } catch (err) {
    console.error('class subjects:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load subject mapping' });
  }
});

/* ---------------------------------------------------------------- classes */

router.post('/classes', requireAuth, requireRole('super_admin', 'principal'), async (req, res) => {
  try {
    const name = String((req.body || {}).name || '').trim();
    const section = String((req.body || {}).section || '').trim();
    const ord = parseInt((req.body || {}).ord, 10);
    if (!name || !['primary', 'junior', 'senior'].includes(section)) {
      return res.status(400).json({ ok: false, error: 'Name and section (primary, junior, senior) are required' });
    }
    const row = await one(
      'INSERT INTO app.classes (name, section, ord) VALUES ($1,$2,$3) RETURNING id',
      [name, section, Number.isFinite(ord) ? ord : 50]
    );
    await q("INSERT INTO app.arms (class_id, name) VALUES ($1, 'A') ON CONFLICT DO NOTHING", [row.id]);
    audit(req, 'class_create', 'class', row.id, { name, section });
    res.status(201).json({ ok: true, id: row.id });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ ok: false, error: 'That class already exists' });
    console.error('class create:', err.message);
    res.status(500).json({ ok: false, error: 'Could not create the class' });
  }
});

router.put('/classes/:id', requireAuth, requireRole('super_admin', 'principal'), async (req, res) => {
  try {
    const b = req.body || {};
    const fields = []; const args = [];
    if (b.name !== undefined) { args.push(String(b.name).trim()); fields.push(`name = $${args.length}`); }
    if (b.section !== undefined) { args.push(b.section); fields.push(`section = $${args.length}`); }
    if (b.ord !== undefined) { args.push(parseInt(b.ord, 10)); fields.push(`ord = $${args.length}`); }
    if (b.hidden !== undefined) { args.push(Boolean(b.hidden)); fields.push(`hidden = $${args.length}`); }
    if (!fields.length) return res.json({ ok: true });
    args.push(req.params.id);
    await q(`UPDATE app.classes SET ${fields.join(', ')} WHERE id = $${args.length}`, args);
    audit(req, 'class_update', 'class', req.params.id, b);
    res.json({ ok: true });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ ok: false, error: 'A class with that name or order already exists' });
    console.error('class update:', err.message);
    res.status(500).json({ ok: false, error: 'Could not update the class' });
  }
});

router.post('/classes/:id/arms', requireAuth, requireRole('super_admin', 'principal'), async (req, res) => {
  try {
    const name = String((req.body || {}).name || '').trim().toUpperCase();
    if (!name) return res.status(400).json({ ok: false, error: 'Arm name is required' });
    const row = await one(
      'INSERT INTO app.arms (class_id, name) VALUES ($1,$2) RETURNING id',
      [req.params.id, name]
    );
    audit(req, 'arm_create', 'arm', row.id, { class_id: req.params.id, name });
    res.status(201).json({ ok: true, id: row.id });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ ok: false, error: 'That arm already exists in this class' });
    console.error('arm create:', err.message);
    res.status(500).json({ ok: false, error: 'Could not add the arm' });
  }
});

router.delete('/arms/:id', requireAuth, requireRole('super_admin', 'principal'), async (req, res) => {
  try {
    const used = await one('SELECT count(*)::int AS n FROM app.students WHERE arm_id = $1', [req.params.id]);
    if (used.n > 0) return res.status(409).json({ ok: false, error: 'Arm still has students — move them first' });
    await q('DELETE FROM app.arms WHERE id = $1', [req.params.id]);
    audit(req, 'arm_delete', 'arm', req.params.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('arm delete:', err.message);
    res.status(500).json({ ok: false, error: 'Could not remove the arm' });
  }
});

/* --------------------------------------------------------------- subjects */

router.post('/subjects', requireAuth, requireRole('super_admin', 'principal'), async (req, res) => {
  try {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    if (!name) return res.status(400).json({ ok: false, error: 'Subject name is required' });
    const row = await one(
      'INSERT INTO app.subjects (name, code, ord) VALUES ($1,$2,$3) RETURNING id',
      [name, b.code ? String(b.code).toUpperCase().slice(0, 6) : null, parseInt(b.ord, 10) || 50]
    );
    if (Array.isArray(b.class_ids)) {
      for (const cid of b.class_ids) {
        await q('INSERT INTO app.class_subjects (class_id, subject_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [cid, row.id]);
      }
    }
    audit(req, 'subject_create', 'subject', row.id, { name });
    res.status(201).json({ ok: true, id: row.id });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ ok: false, error: 'That subject already exists' });
    console.error('subject create:', err.message);
    res.status(500).json({ ok: false, error: 'Could not create the subject' });
  }
});

router.put('/subjects/:id', requireAuth, requireRole('super_admin', 'principal'), async (req, res) => {
  try {
    const b = req.body || {};
    const fields = []; const args = [];
    if (b.name !== undefined) { args.push(String(b.name).trim()); fields.push(`name = $${args.length}`); }
    if (b.code !== undefined) { args.push(b.code || null); fields.push(`code = $${args.length}`); }
    if (b.ord !== undefined) { args.push(parseInt(b.ord, 10)); fields.push(`ord = $${args.length}`); }
    if (!fields.length) return res.json({ ok: true });
    args.push(req.params.id);
    await q(`UPDATE app.subjects SET ${fields.join(', ')} WHERE id = $${args.length}`, args);
    audit(req, 'subject_update', 'subject', req.params.id, b);
    res.json({ ok: true });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ ok: false, error: 'A subject with that name already exists' });
    console.error('subject update:', err.message);
    res.status(500).json({ ok: false, error: 'Could not update the subject' });
  }
});

router.post('/class-subjects/toggle', requireAuth, requireRole('super_admin', 'principal'), async (req, res) => {
  try {
    const { class_id, subject_id, enabled } = req.body || {};
    const deptId = req.body.department_id ? parseInt(req.body.department_id, 10) : null;
    if (deptId) {
      const dept = await one('SELECT 1 FROM app.departments WHERE id = $1', [deptId]);
      if (!dept) return res.status(400).json({ ok: false, error: 'Unknown department' });
    }
    if (enabled) {
      await q(
        `INSERT INTO app.class_subjects (class_id, subject_id, department_id) VALUES ($1,$2,$3)
         ON CONFLICT (class_id, subject_id, COALESCE(department_id, 0)) DO NOTHING`,
        [class_id, subject_id, deptId]
      );
    } else {
      await q(
        'DELETE FROM app.class_subjects WHERE class_id = $1 AND subject_id = $2 AND department_id IS NOT DISTINCT FROM $3',
        [class_id, subject_id, deptId]
      );
    }
    audit(req, 'class_subject_toggle', 'class_subject', `${class_id}:${subject_id}:${deptId || 'core'}`, { enabled });
    res.json({ ok: true });
  } catch (err) {
    console.error('class subject toggle:', err.message);
    res.status(500).json({ ok: false, error: 'Could not change the subject mapping' });
  }
});

/* ------------------------------------------------------ sessions and terms */

router.post('/sessions', requireAuth, requireRole('super_admin'), async (req, res) => {
  try {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    if (!/^\d{4}\/\d{4}$/.test(name)) return res.status(400).json({ ok: false, error: 'Session name looks like 2027/2028' });
    const row = await one(
      'INSERT INTO app.sessions (name, starts_on, ends_on) VALUES ($1,$2,$3) RETURNING id',
      [name, b.starts_on || null, b.ends_on || null]
    );
    audit(req, 'session_create', 'session', row.id, { name });
    res.status(201).json({ ok: true, id: row.id });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ ok: false, error: 'That session already exists' });
    console.error('session create:', err.message);
    res.status(500).json({ ok: false, error: 'Could not create the session' });
  }
});

router.put('/sessions/:id', requireAuth, requireRole('super_admin'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const b = req.body || {};
    if (b.make_current) {
      await q('UPDATE app.sessions SET is_current = FALSE WHERE is_current');
      await q('UPDATE app.sessions SET is_current = TRUE, archived = FALSE WHERE id = $1', [id]);
      audit(req, 'session_current', 'session', id);
    }
    if (b.archived !== undefined) {
      await q('UPDATE app.sessions SET archived = $2, is_current = CASE WHEN $2 THEN FALSE ELSE is_current END WHERE id = $1', [id, Boolean(b.archived)]);
      audit(req, 'session_archive', 'session', id, { archived: Boolean(b.archived) });
    }
    const fields = []; const args = [];
    if (b.starts_on !== undefined) { args.push(b.starts_on || null); fields.push(`starts_on = $${args.length}`); }
    if (b.ends_on !== undefined) { args.push(b.ends_on || null); fields.push(`ends_on = $${args.length}`); }
    if (fields.length) { args.push(id); await q(`UPDATE app.sessions SET ${fields.join(', ')} WHERE id = $${args.length}`, args); }
    res.json({ ok: true });
  } catch (err) {
    console.error('session update:', err.message);
    res.status(500).json({ ok: false, error: 'Could not update the session' });
  }
});

router.post('/terms', requireAuth, requireRole('super_admin'), async (req, res) => {
  try {
    const b = req.body || {};
    const sessionId = parseInt(b.session_id, 10);
    const number = parseInt(b.number, 10);
    if (!sessionId || ![1, 2, 3].includes(number)) return res.status(400).json({ ok: false, error: 'Session and term number (1–3) are required' });
    const row = await one(
      `INSERT INTO app.terms (session_id, number, opens_on, closes_on, next_resumption_on)
       VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [sessionId, number, b.opens_on || null, b.closes_on || null, b.next_resumption_on || null]
    );
    audit(req, 'term_create', 'term', row.id, { sessionId, number });
    res.status(201).json({ ok: true, id: row.id });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ ok: false, error: 'That term already exists in this session' });
    console.error('term create:', err.message);
    res.status(500).json({ ok: false, error: 'Could not create the term' });
  }
});

router.put('/terms/:id', requireAuth, requireRole('super_admin'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const b = req.body || {};
    if (b.make_current) {
      await q('UPDATE app.terms SET is_current = FALSE WHERE is_current');
      await q('UPDATE app.terms SET is_current = TRUE WHERE id = $1', [id]);
      audit(req, 'term_current', 'term', id);
    }
    const fields = []; const args = [];
    if (b.opens_on !== undefined) { args.push(b.opens_on || null); fields.push(`opens_on = $${args.length}`); }
    if (b.closes_on !== undefined) { args.push(b.closes_on || null); fields.push(`closes_on = $${args.length}`); }
    if (b.next_resumption_on !== undefined) { args.push(b.next_resumption_on || null); fields.push(`next_resumption_on = $${args.length}`); }
    if (fields.length) {
      args.push(id);
      await q(`UPDATE app.terms SET ${fields.join(', ')} WHERE id = $${args.length}`, args);
      audit(req, 'term_update', 'term', id, b);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('term update:', err.message);
    res.status(500).json({ ok: false, error: 'Could not update the term' });
  }
});

/* --------------------------------------------------------------- grading */

router.get('/grading', requireAuth, async (req, res) => {
  try {
    const scales = await many('SELECT id, name, is_default FROM app.grading_scales ORDER BY id');
    const bands = await many('SELECT id, scale_id, min_mark, max_mark, grade, remark FROM app.grade_bands ORDER BY min_mark DESC');
    res.json({ ok: true, scales, bands });
  } catch (err) {
    console.error('grading get:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load grading' });
  }
});

router.put('/grading/:scaleId', requireAuth, requireRole('super_admin'), async (req, res) => {
  try {
    const scaleId = parseInt(req.params.scaleId, 10);
    const bands = Array.isArray(req.body && req.body.bands) ? req.body.bands : null;
    if (!bands || !bands.length) return res.status(400).json({ ok: false, error: 'Send the full list of bands' });
    for (const b of bands) {
      if (!(Number(b.min_mark) <= Number(b.max_mark))) {
        return res.status(400).json({ ok: false, error: 'A band has its minimum above its maximum' });
      }
      if (!b.grade || !b.remark) return res.status(400).json({ ok: false, error: 'Every band needs a grade and a remark' });
    }
    await q('DELETE FROM app.grade_bands WHERE scale_id = $1', [scaleId]);
    for (const b of bands) {
      await q(
        'INSERT INTO app.grade_bands (scale_id, min_mark, max_mark, grade, remark) VALUES ($1,$2,$3,$4,$5)',
        [scaleId, b.min_mark, b.max_mark, String(b.grade).toUpperCase(), b.remark]
      );
    }
    audit(req, 'grading_update', 'grading_scale', scaleId, { bands: bands.length });
    res.json({ ok: true });
  } catch (err) {
    console.error('grading update:', err.message);
    res.status(500).json({ ok: false, error: 'Could not save the grading scale' });
  }
});

/* -------------------------------------------------------------- settings */

router.get('/settings', requireAuth, async (req, res) => {
  try {
    const rows = await many('SELECT key, value FROM app.settings');
    const out = {};
    for (const r of rows) out[r.key] = r.value;
    res.json({ ok: true, settings: out });
  } catch (err) {
    console.error('settings get:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load settings' });
  }
});

router.put('/settings', requireAuth, requireRole('super_admin'), async (req, res) => {
  try {
    const updates = req.body || {};
    for (const [key, value] of Object.entries(updates)) {
      if (!['school', 'assessment', 'rating_scale'].includes(key)) continue;
      await q(
        `INSERT INTO app.settings (key, value, updated_at) VALUES ($1,$2,now())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [key, JSON.stringify(value)]
      );
    }
    audit(req, 'settings_update', 'settings', null, Object.keys(updates));
    res.json({ ok: true });
  } catch (err) {
    console.error('settings update:', err.message);
    res.status(500).json({ ok: false, error: 'Could not save settings' });
  }
});

/* --------------------------------------------------------- rating items */

router.get('/rating-items', requireAuth, async (req, res) => {
  try {
    const rows = await many('SELECT id, domain, item, ord FROM app.rating_items ORDER BY domain, ord');
    res.json({ ok: true, items: rows });
  } catch (err) {
    console.error('rating items:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load rating items' });
  }
});

module.exports = router;
