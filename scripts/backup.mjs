// Logical backup of the app schema to a timestamped JSON file.
//
// Usage:
//   DATABASE_URL='postgresql://…' node scripts/backup.mjs [outDir]
//
// Writes:  backups/aec-backup-YYYYMMDD-HHMMSS.json   (default outDir: ./backups)
//
// What it does: reads every table in the `app` schema and dumps its rows to
// JSON. A backup is the one thing that must never silently produce an empty
// file, so it prints per-table counts and exits non-zero when anything fails.
//
// Restore: see docs/DEPLOYMENT.md "Restore from a backup" — the short version
// is a small Node script that INSERTs the rows back in table order
// (users, sessions, students, enrolments, teachers …, scores, attendance,
// behaviour, approvals, result_pins, audit_log) after truncating them.
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
// Insert order matters only for restore (FKs); dump order is discovery order.
const outDir = process.argv[2] || path.resolve(process.cwd(), 'backups');
fs.mkdirSync(outDir, { recursive: true });

const client = new pg.Client({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false },
});

await client.connect();
try {
  const tables = (await client.query(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'app' AND table_type = 'BASE TABLE'
        AND table_name <> '_migrations'
      ORDER BY table_name`
  )).rows.map((r) => r.table_name);

  const dump = {
    meta: {
      app: 'ACQUIRED EDUCATIONAL CONSULT school system',
      schema: 'app',
      created_at: new Date().toISOString(),
      tables: tables.length,
    },
    tables: {},
  };

  let totalRows = 0;
  for (const t of tables) {
    const rows = (await client.query(`SELECT * FROM app."${t.replace(/"/g, '""')}"`)).rows;
    dump.tables[t] = rows;
    totalRows += rows.length;
    console.log(`  ${t.padEnd(20)} ${rows.length}`);
  }
  dump.meta.total_rows = totalRows;

  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14); // YYYYMMDDHHMMSS
  const file = path.join(outDir, `aec-backup-${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify(dump, null, 1), { mode: 0o600 });
  console.log(`\nBackup written: ${file}  (${totalRows} rows, ${tables.length} tables)`);
} finally {
  await client.end();
}
