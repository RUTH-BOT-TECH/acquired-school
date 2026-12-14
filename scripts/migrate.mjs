// Applies every db/migrations/*.sql file in order, once, inside a transaction.
// Usage: DATABASE_URL='postgresql://…' npm run migrate
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, '..', 'db', 'migrations');
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const client = new pg.Client({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false },
});

await client.connect();
await client.query(`CREATE SCHEMA IF NOT EXISTS app`);
await client.query(`CREATE TABLE IF NOT EXISTS app._migrations (
  name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);

const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
let applied = 0;
for (const f of files) {
  const done = await client.query('SELECT 1 FROM app._migrations WHERE name = $1', [f]);
  if (done.rowCount) {
    console.log('skip   ', f);
    continue;
  }
  const sql = fs.readFileSync(path.join(dir, f), 'utf8');
  console.log('apply  ', f);
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('INSERT INTO app._migrations (name) VALUES ($1)', [f]);
    await client.query('COMMIT');
    applied += 1;
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('FAILED ', f, '\n', err.message);
    await client.end();
    process.exit(1);
  }
}
console.log(applied ? `done — ${applied} migration(s) applied` : 'database is up to date');
await client.end();
