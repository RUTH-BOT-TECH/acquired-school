# ACQUIRED EDUCATIONAL CONSULT — School Management System

**Building New Generation** — students, staff, scores, approvals, report cards,
broadsheets and an online result-check portal for one school.

A complete, working application (not a mock-up): React + Vite front end, Node +
Express API, PostgreSQL (Supabase) database with row-level security, real
authentication, and PDF/Excel exports.

---

## 1. What is in the box

| Area | What it does |
|---|---|
| **Roles** | Super Administrator, Principal, Teacher, plus a public result portal for parents/students |
| **Students** | Register/edit, auto admission numbers, passport photo (JPG/PNG, stored in the DB), class + arm, guardian details, bulk Excel import |
| **Classes** | Basic 1–6, JSS 1–3, SS 1–3; arms A/B/C creatable per class; subject mapping per class |
| **Subjects** | 21 subjects, toggle which class offers which |
| **Teachers** | Scoped to assigned class/subject pairs only; CA1 (10) + CA2 (30) + Exam (60) entry with max validation, drafts, submit for approval, change history |
| **Grading** | Default 80–100 A … 0–39 F scale, editable; customisable assessment breakdown (CA1/CA2/Exam maxima) |
| **Workflow** | Teacher submits → Principal approves or returns (with reason) → Registrar (super admin) publishes → only published results are visible on the portal; corrections are audited |
| **Report card** | Printable A4 PDF per student — logo, motto, photo, biodata, score table, average, position, grading scale, attendance, affective + psychomotor ratings, teacher/principal comments, next-term resumption date, three signature lines |
| **Broadsheet** | Whole-class grid — every subject, totals, averages, grades, positions; print, Excel and PDF |
| **Result portal** | Public check with Admission Number + Result PIN + Session + Term; shows only the student's own published result and a **Download Report Card PDF** button; PIN entry is rate-limited |
| **Attendance** | Daily present/absent/late/excused by teachers; term totals appear on the report card |
| **Analytics** | Overall school performance, class averages, subject performance, best students, students needing support, attendance, term comparison charts — management only |
| **Sessions/Terms** | Create sessions and 3 terms with opening/closing/resumption dates; archive; view history |
| **Security** | bcrypt password hashing, SHA-256 PIN hashes (plain PIN shown once at generation), HTTP-only session cookies, RBAC on every route, audit log, rate limits on login and result checks, photos in the DB (no public bucket), RLS with no policies on every table |

## 2. Prerequisites

- **Node.js 20+** and npm
- A **PostgreSQL 14+** database — free Supabase project works (see `DEPLOYMENT.md`)
- A **Vercel** account for hosting (or any Node host)

## 3. Quick start (local)

```bash
# 1. install
npm install

# 2. point at a database
cp .env.example .env        # then put your DATABASE_URL in .env
export DATABASE_URL='postgresql://…'     # or: set -a; source .env; set +a

# 3. create the schema + reference data (12 classes, 21 subjects, grading scale,
#    session 2026/2027 with three terms, rating items)
npm run migrate

# 4. create the staff accounts (and, optionally, demo data)
ADMIN_PASSWORD='Choose-A-Strong-One' SEED_DEMO=1 npm run seed

# 5. build the front end and start the server
npm run build
npm start                   # http://localhost:3000
```

Open http://localhost:3000 and sign in at **/login** with the super-admin
username `admin` and the password you passed as `ADMIN_PASSWORD`.

> For development with hot reload: `npm run dev` (Vite) in one terminal and
> `npm start` (API) in another. Vite proxies `/api` to `localhost:3000`.

### Seed accounts (created by `npm run seed`)

| Role | Username | Password |
|---|---|---|
| Super Administrator | `admin` | the `ADMIN_PASSWORD` you set (printed once if omitted) |
| Principal | `principal` | `PRINCIPAL_PASSWORD` env, default `Principal#2026` |
| Teacher (Maths — JSS 1, SS 1; form teacher JSS 1A) | `t.okafor` | `TEACHER_PASSWORD` env, default `Teacher#2026` |
| Teacher (English — JSS 1, Basic 5; form teacher SS 1A) | `t.bello` | `TEACHER_PASSWORD` env, default `Teacher#2026` |

All staff except the super admin are flagged `must_change_password` — they
are asked to choose their own password at first sign-in.

### Demo data (`SEED_DEMO=1`)

- 68 fictional students (names like *Kelechi Adebisi*) marked `is_demo = TRUE`
  across Basic 2, Basic 5, JSS 1, JSS 3, SS 1 and SS 2 — lab demonstrations
  are labelled as sample data in the UI.
- Scores for every class-subject, 4 weeks of attendance, all 13 behaviour
  ratings per student, teacher/principal comments.
- Approval states: **JSS 1 published** (so the portal works immediately),
  **SS 1 approved** (principal approved, not yet published), the rest
  **submitted**.
- Three demo result PINs printed once by the seed for the first three JSS 1
  students. Example output:

  ```
  ACQ-2026-1021D  Kelechi Adebisi  →  PIN X2WY-HSR8-5YPF
  ACQ-2026-1022D  Kemi Ibrahim     →  PIN 3JET-D2PV-XA4V
  ACQ-2026-1023D  Tunde Eze        →  PIN FCT5-YPDA-UCKB
  ```

  (PINs in your database will differ — the seed prints the real ones.)

To re-seed the demo data: delete demo students first
(`DELETE FROM app.students WHERE is_demo;`), then run the seed again.

## 4. Try the flows

1. **Result portal** — open the landing page → *Check Result* → enter
   `ACQ-2026-1021D`, the PIN from the seed output, session 2026/2027, Term 1
   → view the card → **Download Report Card PDF**.
2. **Teacher** — sign in as `t.bello` → choose *Basic 5 · English Language* →
   enter/edit scores (try 99 in CA1 to see the validation) → Save draft →
   Submit for approval. Open a score to see its change history.
3. **Principal** — sign in as `principal` → Results → open *Basic 5* → Approve
   or Return with a reason.
4. **Registrar** — sign in as `admin` → publish an approved class → the
   results become visible on the portal. Reopen a published class with a
   reason to make a correction (audited).
5. **Broadsheet** — admin → Broadsheet → pick class/arm/term → Print, or
   export Excel/PDF.
6. **Analytics** — admin → Analytics.
7. **Bulk import** — Students → Import → download the template → fill →
   upload.

## 5. Project layout

```
api/index.js            Vercel entry (re-exports server/)
db/migrations/          001 schema · 002 reference data · 003/004 fixes
server/
  index.js              Express app: API + static front end
  db.js                 pg pool + q/one/many/tx helpers
  lib/auth.js           sessions, bcrypt, RBAC, audit
  lib/academics.js      terms, class/arm helpers
  lib/results.js        report-card builder (totals, positions, attendance, ratings)
  routes/               auth, public, admin, structure, teacher, results, pins
scripts/
  migrate.mjs           applies db/migrations/*.sql once each
  seed.mjs              staff + demo data
  backup.mjs            logical JSON backup
tests/api.test.js       16 end-to-end API tests
src/                    React front end (Tailwind v4, lucide, jspdf, xlsx)
docs/                   SETUP (this) · DATABASE · DEPLOYMENT · ADMIN_GUIDE
public/img/             official circular logo (torch, open book, shield)
```

## 6. Common commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server (hot reload) on :5173, proxies `/api` → :3000 |
| `npm run build` | production front-end build into `dist/` |
| `npm start` | Express server (API + built front end) on `$PORT` (3000) |
| `npm run migrate` | apply any new `db/migrations/*.sql` |
| `npm run seed` | staff accounts + (with `SEED_DEMO=1`) demo data |
| `npm run backup` | dump every `app.*` table to `backups/aec-backup-YYYYMMDDHHMMSS.json` |
| `npm test` | 16 API tests against `$DATABASE_URL` (creates and removes its own ZZTEST records) |
| `npm run typecheck` | TypeScript check of the front end |

## 7. Environment variables

See `.env.example`. The only required one is `DATABASE_URL`.

## 8. Bespoke details worth knowing

- **Colours** are the Acquired Prep palette (brand `#0b5cab`, ink `#0b3f76`,
  surface white / `#f3f3f2` background) — the school's official logo is used
  as-is in the header, report cards and PDFs.
- **Admission numbers** are generated as `ACQ-<year>-<sequence>` (e.g.
  `ACQ-2026-1025`, demo students carry a `D` suffix).
- **Positions** handle ties transparently: tied students share a position and
  the card shows a "tied average" note; the next position skips accordingly.
- **Default grading scale:** 80–100 A Excellent · 70–79 B Very Good ·
  60–69 C Good · 50–59 D Pass · 40–49 E Fair · 0–39 F Fail (editable in
  Admin → Grading).
- **Assessment maxima:** CA1 10 · CA2 30 · Exam 60 (editable in Admin →
  Grading; teachers are validated against the current maxima).
- **Result PINs** are generated per student or per class in Admin → PINs;
  they are shown once, printed for distribution, and stored only as SHA-256
  hashes (`sha256("aec-pin:" + PIN)`), format `XXXX-XXXX-XXXX` from an
  unambiguous alphabet (no 0/O/1/I/L).
- **Rate limits:** 10 failed logins per 15 minutes per IP; the public result
  check refuses after 12 failed attempts per IP in 10 minutes.
- **Audit log:** every write of consequence (registration, score edit,
  submit, approve, return, publish, reopen, PIN generate/revoke, settings,
  password change) is recorded in `app.audit_log`, including the reason for
  reopen/return.
