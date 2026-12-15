'use strict';

const express = require('express');
const { one, q } = require('../db');
const {
  currentUser, requireAuth, createSession, destroySession, hashPassword, verifyPassword,
  setSessionCookie, clearSessionCookie, parseCookies, audit,
} = require('../lib/auth');

const router = express.Router();

const isSecure = (req) => req.secure || req.headers['x-forwarded-proto'] === 'https';

const MAX_FAILS = 10;
const WINDOW_MIN = 15;

async function tooManyFails(ip) {
  const row = await one(
    `SELECT count(*)::int AS n FROM app.login_attempts
      WHERE ok = FALSE AND ip = $1 AND at > now() - make_interval(mins => $2)`,
    [ip, WINDOW_MIN]
  );
  return (row ? row.n : 0) >= MAX_FAILS;
}

function ipOf(req) {
  return (req.headers['x-forwarded-for'] || req.ip || '').toString().split(',')[0].trim();
}

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const ip = ipOf(req);
    if (!username || !password) {
      return res.status(400).json({ ok: false, error: 'Enter your username and password' });
    }
    if (await tooManyFails(ip)) {
      return res.status(429).json({ ok: false, error: 'Too many attempts. Try again in 15 minutes.' });
    }
    const user = await one(
      'SELECT id, role, username, full_name, password_hash, active, must_change_password, student_id FROM app.users WHERE lower(username) = lower($1)',
      [String(username).trim()]
    );
    const okPassword = user && user.active && (await verifyPassword(String(password), user.password_hash));
    await q('INSERT INTO app.login_attempts (username, ip, ok) VALUES ($1, $2, $3)', [String(username).slice(0, 80), ip, Boolean(okPassword)]);
    if (!okPassword) {
      return res.status(401).json({ ok: false, error: 'Incorrect username or password' });
    }
    await q('UPDATE app.users SET last_login_at = now() WHERE id = $1', [user.id]);
    const token = await createSession(user.id);
    setSessionCookie(res, token, { secure: isSecure(req) });
    audit(req, 'login', 'user', user.id);
    res.json({
      ok: true,
      user: {
        id: user.id, role: user.role, username: user.username, full_name: user.full_name,
        must_change_password: user.must_change_password, student_id: user.student_id,
      },
    });
  } catch (err) {
    console.error('login failed:', err.message);
    res.status(500).json({ ok: false, error: 'Could not sign in right now. Try again.' });
  }
});

router.post('/logout', async (req, res) => {
  try {
    const cookies = parseCookies(req);
    if (cookies.aec_session) await destroySession(cookies.aec_session);
    clearSessionCookie(res, { secure: isSecure(req) });
    res.json({ ok: true });
  } catch {
    res.json({ ok: true });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  res.json({
    ok: true,
    user: {
      id: req.user.id, role: req.user.role, username: req.user.username,
      full_name: req.user.full_name, email: req.user.email, phone: req.user.phone,
      staff_no: req.user.staff_no, must_change_password: req.user.must_change_password,
      student_id: req.user.student_id,
    },
  });
});

router.post('/change-password', requireAuth, async (req, res) => {
  try {
    const { current_password, new_password } = req.body || {};
    if (!current_password || !new_password) {
      return res.status(400).json({ ok: false, error: 'Enter your current and new password' });
    }
    if (String(new_password).length < 8) {
      return res.status(400).json({ ok: false, error: 'New password must be at least 8 characters' });
    }
    const row = await one('SELECT password_hash FROM app.users WHERE id = $1', [req.user.id]);
    if (!(await verifyPassword(String(current_password), row.password_hash))) {
      return res.status(400).json({ ok: false, error: 'Current password is incorrect' });
    }
    await q('UPDATE app.users SET password_hash = $1, must_change_password = FALSE WHERE id = $2', [
      await hashPassword(String(new_password)), req.user.id,
    ]);
    audit(req, 'change_password', 'user', req.user.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('change password:', err.message);
    res.status(500).json({ ok: false, error: 'Could not change the password' });
  }
});

module.exports = router;
module.exports.currentUser = currentUser;
