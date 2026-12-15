'use strict';

/* Student portal — a signed-in student sees ONLY their own report card.
   Accounts are created by the admin/principal (Students → Create logins);
   there is no self-signup. */

const express = require('express');
const { one } = require('../db');
const { requireAuth, requireRole } = require('../lib/auth');
const { buildReportCard, getSettings } = require('../lib/results');

const router = express.Router();
router.use(requireAuth, requireRole('student'));

function myStudentId(req, res) {
  const id = Number(req.user && req.user.student_id);
  if (!id) {
    res.status(400).json({ ok: false, error: 'This login is not linked to a student record' });
    return null;
  }
  return id;
}

/* own report card — term defaults to the current one */
router.get('/report-card', async (req, res) => {
  try {
    const studentId = myStudentId(req, res);
    if (!studentId) return;
    let termId = parseInt(String(req.query.term_id || ''), 10);
    if (!termId) {
      const settings = await getSettings();
      termId = Number(settings.current_term_id || 0);
      if (!termId) {
        const cur = await one('SELECT id FROM app.terms WHERE is_current ORDER BY id LIMIT 1');
        termId = Number(cur && cur.id) || 0;
      }
    }
    if (!termId) return res.status(400).json({ ok: false, error: 'No term selected' });
    const card = await buildReportCard(studentId, termId);
    if (!card) return res.status(404).json({ ok: false, error: 'Result not found' });
    res.json({ ok: true, card });
  } catch (err) {
    console.error('student report-card:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load the report card' });
  }
});

/* own passport photo */
router.get('/photo', async (req, res) => {
  try {
    const studentId = myStudentId(req, res);
    if (!studentId) return;
    const row = await one('SELECT photo, photo_mime FROM app.students WHERE id = $1', [studentId]);
    if (!row || !row.photo) return res.status(404).json({ ok: false, error: 'No photo' });
    res.setHeader('Content-Type', row.photo_mime || 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(row.photo);
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Failed to load photo' });
  }
});

module.exports = router;
