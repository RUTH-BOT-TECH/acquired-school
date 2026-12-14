'use strict';

const express = require('express');
const crypto = require('crypto');
const { one, q } = require('../db');
const { buildReportCard } = require('../lib/results');

/**
 * Public result checking. No login — admission number + result PIN + term.
 *
 * Rules that must never bend:
 *   - only results with status = 'published' are returned
 *   - PINs are compared as hashes; the plain PIN is never stored or echoed
 *   - the response never contains anything but the published report card
 *   - attempts are rate-limited per IP
 */
const router = express.Router();

const MAX_ATTEMPTS = 12;
const WINDOW_MIN = 10;

function hashPin(pin) {
  return crypto.createHash('sha256').update(`aec-pin:${pin}`).digest('hex');
}

function ipOf(req) {
  return (req.headers['x-forwarded-for'] || req.ip || '').toString().split(',')[0].trim();
}

async function tooMany(ip) {
  const row = await one(
    `SELECT count(*)::int AS n FROM app.check_attempts
      WHERE ok = FALSE AND ip = $1 AND at > now() - make_interval(mins => $2)`,
    [ip, WINDOW_MIN]
  );
  return (row ? row.n : 0) >= MAX_ATTEMPTS;
}

const fail = (res) =>
  res.status(401).json({ ok: false, error: 'Those details do not match any published result. Check the admission number, PIN and term.' });

router.post('/check', async (req, res) => {
  try {
    const ip = ipOf(req);
    const body = req.body || {};
    const admissionNo = String(body.admission_no || '').trim().toUpperCase();
    const pin = String(body.pin || '').trim().toUpperCase();
    const termId = parseInt(body.term_id, 10);

    if (await tooMany(ip)) {
      return res.status(429).json({ ok: false, error: 'Too many attempts. Please wait 10 minutes.' });
    }
    if (!admissionNo || !pin || !termId) {
      return res.status(400).json({ ok: false, error: 'Enter your admission number, result PIN and select the term' });
    }

    const attempt = async (ok) =>
      q('INSERT INTO app.check_attempts (admission_no, ip, ok) VALUES ($1,$2,$3)', [admissionNo.slice(0, 30), ip, ok]);

    const student = await one('SELECT id FROM app.students WHERE admission_no = $1', [admissionNo]);
    if (!student) { await attempt(false); return fail(res); }

    const pinRow = await one(
      `SELECT id, uses FROM app.result_pins
        WHERE pin_hash = $1 AND active
          AND (student_id IS NULL OR student_id = $2)
          AND (term_id IS NULL OR term_id = $3)
        ORDER BY (student_id = $2) DESC, (term_id = $3) DESC
        LIMIT 1`,
      [hashPin(pin), student.id, termId]
    );
    if (!pinRow) { await attempt(false); return fail(res); }

    // only published results ever leave the building
    const published = await one(
      "SELECT 1 FROM app.result_approvals WHERE student_id = $1 AND term_id = $2 AND status = 'published'",
      [student.id, termId]
    );
    if (!published) { await attempt(false); return fail(res); }

    const card = await buildReportCard(student.id, termId);
    if (!card) { await attempt(false); return fail(res); }

    await attempt(true);
    await q('UPDATE app.result_pins SET uses = uses + 1, last_used_at = now() WHERE id = $1', [pinRow.id]);

    // the photo travels as a data URL so the card can be printed offline
    const photo = await one('SELECT photo, photo_mime FROM app.students WHERE id = $1', [student.id]);
    let photoDataUrl = null;
    if (photo && photo.photo) {
      photoDataUrl = `data:${photo.photo_mime || 'image/jpeg'};base64,${Buffer.from(photo.photo).toString('base64')}`;
    }
    res.json({ ok: true, card: { ...card, photo_data_url: photoDataUrl } });
  } catch (err) {
    console.error('check:', err.message);
    res.status(500).json({ ok: false, error: 'Could not check the result right now' });
  }
});

/** Sessions and terms for the public form (no student data — just the calendar). */
router.get('/structure/lookup-pub', async (req, res) => {
  try {
    const { many } = require('../db');
    const sessions = await many('SELECT id, name FROM app.sessions WHERE archived = FALSE ORDER BY name DESC');
    const terms = await many('SELECT id, session_id, number, is_current FROM app.terms ORDER BY session_id, number');
    res.json({ ok: true, sessions, terms });
  } catch (err) {
    console.error('lookup-pub:', err.message);
    res.status(500).json({ ok: false, error: 'Could not load terms' });
  }
});

/** What terms exist to choose from on the public form — published ones only. */
router.get('/terms', async (req, res) => {
  try {
    const rows = await one(
      `SELECT count(DISTINCT (ra.student_id, ra.term_id))::int AS n
         FROM app.result_approvals ra WHERE ra.status = 'published'`
    );
    res.json({ ok: true, published_results: rows ? rows.n : 0 });
  } catch {
    res.json({ ok: true, published_results: 0 });
  }
});

/** Logo bytes for the report card (no auth — it is on the public homepage). */
router.get('/logo', async (req, res) => {
  try {
    const fs = require('fs');
    const path = require('path');
    const f = path.join(__dirname, '..', '..', 'public', 'img', 'logo.png');
    if (!fs.existsSync(f)) return res.status(404).end();
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(f);
  } catch {
    res.status(404).end();
  }
});

module.exports = router;
