'use strict';

const express = require('express');
const crypto = require('crypto');
const { many, one, q, tx } = require('../db');
const { requireAuth, requireRole, audit } = require('../lib/auth');

/**
 * Result PINs. The plain PIN is generated here, shown ONCE in the response,
 * and stored only as a SHA-256 hash. Nobody — not even the super admin — can
 * read a PIN back out of the database afterwards.
 */
const router = express.Router();
router.use(requireAuth, requireRole('super_admin'));

function hashPin(pin) {
  return crypto.createHash('sha256').update(`aec-pin:${pin}`).digest('hex');
}

function makePin() {
  // 12 characters, unambiguous alphabet (no 0/O/1/I/L)
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = crypto.randomBytes(12);
  for (let i = 0; i < 12; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return `${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8, 12)}`;
}

router.get('/', async (req, res) => {
  try {
    const rows = await many(
      `SELECT p.id, p.student_id, st.full_name, st.admission_no, p.session_id, s.name AS session_name,
              p.term_id, t.number AS term_number, p.batch, p.active, p.uses, p.last_used_at, p.created_at
         FROM app.result_pins p
         LEFT JOIN app.students st ON st.id = p.student_id
         LEFT JOIN app.sessions s ON s.id = p.session_id
         LEFT JOIN app.terms t ON t.id = p.term_id
        ORDER BY p.id DESC LIMIT 300`
    );
    res.json({ ok: true, pins: rows });
  } catch (err) {
    console.error('pins list:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load PINs' });
  }
});

/** Generate a PIN for one student for a term (or a batch for a class arm). */
router.post('/generate', async (req, res) => {
  try {
    const { student_id, class_id, arm_id, term_id } = req.body || {};
    const termId = parseInt(term_id, 10) || null;
    const batch = crypto.randomBytes(3).toString('hex').toUpperCase();

    let targets = [];
    if (student_id) {
      const st = await one('SELECT id, full_name, admission_no FROM app.students WHERE id = $1', [student_id]);
      if (!st) return res.status(404).json({ ok: false, error: 'Student not found' });
      targets = [st];
    } else if (class_id && arm_id) {
      targets = await many(
        "SELECT id, full_name, admission_no FROM app.students WHERE class_id = $1 AND arm_id = $2 AND status = 'active' ORDER BY full_name",
        [parseInt(class_id, 10), parseInt(arm_id, 10)]
      );
    } else {
      return res.status(400).json({ ok: false, error: 'Give a student, or a class and arm' });
    }
    if (!targets.length) return res.status(400).json({ ok: false, error: 'No students found' });

    const term = termId ? await one('SELECT id, session_id FROM app.terms WHERE id = $1', [termId]) : null;
    const issued = [];
    await tx(async (client) => {
      for (const st of targets) {
        const pin = makePin();
        await client.query(
          `INSERT INTO app.result_pins (pin_hash, student_id, session_id, term_id, batch, created_by)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [hashPin(pin), st.id, term ? term.session_id : null, termId, batch, req.user.id]
        );
        issued.push({ student_id: st.id, full_name: st.full_name, admission_no: st.admission_no, pin });
      }
    });
    audit(req, 'pins_generate', 'result_pin', batch, { count: issued.length, term_id: termId });
    // The only time a plain PIN ever leaves this server:
    res.status(201).json({ ok: true, batch, pins: issued });
  } catch (err) {
    console.error('pins generate:', err.message);
    res.status(500).json({ ok: false, error: 'Could not generate PINs' });
  }
});

router.post('/:id/revoke', async (req, res) => {
  try {
    await q('UPDATE app.result_pins SET active = FALSE WHERE id = $1', [req.params.id]);
    audit(req, 'pin_revoke', 'result_pin', req.params.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('pin revoke:', err.message);
    res.status(500).json({ ok: false, error: 'Could not revoke the PIN' });
  }
});

module.exports = router;
