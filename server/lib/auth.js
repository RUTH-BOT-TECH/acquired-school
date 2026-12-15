'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { q, one } = require('../db');

const SESSION_DAYS = 7;
const COOKIE = 'aec_session';

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function setSessionCookie(res, token, { secure }) {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  const parts = [
    `${COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (secure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res, { secure }) {
  const parts = [`${COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (secure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await q(
    `INSERT INTO app.auth_tokens (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(days => $3))`,
    [hashToken(token), userId, SESSION_DAYS]
  );
  // opportunistic cleanup — never let it fail a login
  q('DELETE FROM app.auth_tokens WHERE expires_at < now()').catch(() => {});
  return token;
}

async function destroySession(token) {
  if (!token) return;
  await q('DELETE FROM app.auth_tokens WHERE token_hash = $1', [hashToken(token)].map((x) => x));
}

/** Resolve the signed-in user (cookie first, then Authorization: Bearer). */
async function currentUser(req) {
  const cookies = parseCookies(req);
  let token = cookies[COOKIE] || '';
  if (!token && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.slice(7).trim();
  }
  if (!token) return null;
  const row = await one(
    `SELECT u.id, u.role, u.username, u.full_name, u.email, u.phone, u.staff_no,
            u.active, u.must_change_password, u.student_id, t.expires_at
       FROM app.auth_tokens t
       JOIN app.users u ON u.id = t.user_id
      WHERE t.token_hash = $1 AND t.expires_at > now()`,
    [hashToken(token)]
  );
  if (!row || !row.active) return null;
  return row;
}

function requireAuth(req, res, next) {
  currentUser(req)
    .then((user) => {
      if (!user) return res.status(401).json({ ok: false, error: 'Sign in to continue' });
      req.user = user;
      next();
    })
    .catch(next);
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ ok: false, error: 'Sign in to continue' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ ok: false, error: 'You do not have access to this' });
    }
    next();
  };
}

function hashPassword(plain) {
  return bcrypt.hash(plain, 11);
}

function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

/** Add a row to the audit log. Never throws. */
function audit(req, action, entity, entityId, detail, reason) {
  const actor = req && req.user ? req.user : null;
  const ip = req ? (req.headers['x-forwarded-for'] || req.ip || '').toString().split(',')[0].trim() : null;
  q(
    `INSERT INTO app.audit_log (actor_id, actor, role, action, entity, entity_id, detail, reason, ip)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      actor ? actor.id : null,
      actor ? actor.username : 'system',
      actor ? actor.role : 'system',
      action,
      entity || null,
      entityId != null ? String(entityId) : null,
      detail ? JSON.stringify(detail) : null,
      reason || null,
      ip,
    ]
  ).catch((err) => console.warn('[audit] failed:', err.message));
}

module.exports = {
  COOKIE,
  currentUser,
  requireAuth,
  requireRole,
  createSession,
  destroySession,
  hashPassword,
  verifyPassword,
  setSessionCookie,
  clearSessionCookie,
  parseCookies,
  audit,
  hashToken,
};
