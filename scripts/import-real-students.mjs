#!/usr/bin/env node
/**
 * Import the real student register (scripts/data/real-students.json) class by class.
 * Each class is imported separately, names sorted alphabetically (surname first),
 * is_demo=false, admission numbers auto-generated (placeholders until the school
 * supplies the real ones).
 *
 * Usage:
 *   node scripts/import-real-students.mjs            # import every class listed in the file
 *   node scripts/import-real-students.mjs "JSS 3"    # only these classes
 *
 * Env: BASE_URL (default https://acquired-school.vercel.app), ADMIN_USER, ADMIN_PASS
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const BASE = process.env.BASE_URL || 'https://acquired-school.vercel.app';
const USER = process.env.ADMIN_USER || 'admin';
const PASS = process.env.ADMIN_PASS || 'Admin#2026';

const here = dirname(fileURLToPath(import.meta.url));
const roster = JSON.parse(readFileSync(join(here, 'data', 'real-students.json'), 'utf8'));
const wanted = process.argv.slice(2);

function cookieFrom(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || ''];
  return raw.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
}

async function api(path, { method = 'GET', body, cookie } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, cookie: cookieFrom(res) };
}

const login = await api('/api/auth/login', { method: 'POST', body: { username: USER, password: PASS } });
if (!login.data.ok) { console.error('Login failed:', login.data); process.exit(1); }
const cookie = login.cookie;
console.log(`Logged in as ${login.data.user.username} (${login.data.user.role})`);

const lookup = await api('/api/structure/lookup', { cookie });
const byName = new Map(lookup.data.classes.map((c) => [c.name, c]));

for (const grp of roster.classes) {
  if (wanted.length && !wanted.includes(grp.class)) continue;
  const cls = byName.get(grp.class);
  if (!cls) { console.error(`!! class "${grp.class}" not found in structure`); continue; }
  const arm = lookup.data.arms.find((a) => a.class_id === cls.id);
  const names = [...grp.names].sort((a, b) => a.localeCompare(b, 'en'));
  console.log(`\n=== ${grp.class} Arm ${arm.name} — ${names.length} students (target ${grp.count_target}${grp.pending ? ` + ${grp.pending.length} pending` : ''}) ===`);
  for (const full_name of names) {
    const r = await api('/api/admin/students', {
      method: 'POST',
      cookie,
      body: { full_name, class_id: cls.id, arm_id: arm.id },
    });
    if (r.data.ok) console.log(`  ✓ ${full_name} → ${r.data.admission_no}`);
    else console.error(`  ✗ ${full_name}: ${r.data.error || r.status}`);
  }
}
console.log('\nDone.');
