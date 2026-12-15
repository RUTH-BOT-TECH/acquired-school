'use strict';

const path = require('path');
const express = require('express');
const { one } = require('./db');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '3mb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

/* ------------------------------------------------------------------ API */

app.get('/api/health', async (req, res) => {
  try {
    const r = await one('SELECT now() AS at');
    res.json({ ok: true, db: 'up', at: r.at });
  } catch (err) {
    res.status(500).json({ ok: false, db: 'down', error: err.message });
  }
});

app.get('/api/public/school', async (req, res) => {
  try {
    const rows = await require('./db').many("SELECT key, value FROM app.settings WHERE key = 'school'");
    res.json({ ok: true, school: rows[0] ? rows[0].value : {} });
  } catch {
    res.json({ ok: true, school: { name: 'ACQUIRED EDUCATIONAL CONSULT', motto: 'BUILDING NEW GENERATION' } });
  }
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/public', require('./routes/public'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/structure', require('./routes/structure'));
app.use('/api/teacher', require('./routes/teacher'));
app.use('/api/student', require('./routes/student'));
app.use('/api/results', require('./routes/results'));
app.use('/api/pins', require('./routes/pins'));

app.use('/api', (req, res) => res.status(404).json({ ok: false, error: 'Not found' }));

// eslint-disable-next-line no-unused-vars
app.use('/api', (err, req, res, next) => {
  console.error('[api] unhandled:', err.message);
  res.status(500).json({ ok: false, error: 'Something went wrong on the server' });
});

/* ----------------------------------------------------- static front-end */

const dist = path.join(__dirname, '..', 'dist');
app.use(express.static(dist, { index: false, maxAge: '1h' }));
app.use('/img', express.static(path.join(__dirname, '..', 'public', 'img')));

app.get('*', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, must-revalidate');
  res.sendFile(path.join(dist, 'index.html'));
});

module.exports = app;

if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, '0.0.0.0', () => console.log(`[aec] listening on :${port}`));
}
