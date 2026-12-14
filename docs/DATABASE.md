# Database — schema, migrations, security model

Everything lives in the `app` schema of a single PostgreSQL database.
`db/migrations/*.sql` are applied in order by `npm run migrate` and recorded
in `app._migrations`, so each file runs exactly once.

## Migrations

| File | What it does |
|---|---|
| `001_schema.sql` | All tables, indexes, constraints; RLS enablement; revokes schema access from `PUBLIC`/`anon`/`authenticated` |
| `002_reference.sql` | Reference data: 12 classes + arm A, 21 subjects + class-level mappings, the default grading scale (80–100 A … 0–39 F), 13 rating items (7 affective, 6 psychomotor), settings (`school`, `assessment` 20/20/60 — retuned to 10/30/60 by migration 005, `rating_scale` 1–5), session 2026/2027 + 3 terms (T1 current 2026-09-14 → 2026-12-18, next resumption 2027-01-11; T2 2027-01-11 → 2027-04-02, next 2027-04-26; T3 2027-04-26 → 2027-07-16, next 2027-09-13) |
| `003_teacher_assignment_dedupe.sql` | Removes duplicate teacher assignments and adds a partial unique index `teacher_assignments_identity (teacher_id, subject_id, class_id, session_id, COALESCE(arm_id,-1))` so "whole class" (`arm_id IS NULL`) assignments can't stack up (NULL ≠ NULL in a normal UNIQUE) |
| `004_audit_log_reason.sql` | Adds `app.audit_log.reason TEXT` — the audit helper had always written it and every audit insert was silently failing |
| `005_assessment_10_30_60.sql` | Changes the assessment breakdown to CA1 10 · CA2 30 · Exam 60 (still /100); rescales the seeded demo scores to the new maxima |

### Adding a migration

Create `db/migrations/005_<name>.sql` with idempotent SQL
(`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS` …), then
`npm run migrate`. The runner wraps each file in a transaction.

## Tables (the spec's list, plus supporting tables)

| Table | Purpose / key columns |
|---|---|
| `users` | Staff accounts. `role` ∈ `super_admin · principal · teacher`; `username` unique; `password_hash` (bcrypt cost 11); `must_change_password`; `active` |
| `auth_tokens` | Session tokens — only the SHA-256 hash is stored; 7-day expiry |
| `login_attempts` | Failed-login rate limiting (5 per 15 min per username+IP) |
| `sessions` (academic) | Academic sessions (`name` like `2026/2027`, `starts_on`, `ends_on`, `is_current`, `archived`). Partial unique index guarantees one current session |
| `terms` | `session_id`, `number` 1–3, `opens_on`, `closes_on`, `next_resumption_on`, `is_current` |
| `classes` | Basic 1–6, JSS 1–3, SS 1–3 (`section` = primary / junior / senior, `ord`) |
| `arms` | Arms per class (`class_id`, `name` A/B/C). The `students.arm_id` FK references this table (named `arms` rather than `class_arms`; same concept) |
| `subjects` | 21 subjects (`name`, `code`, `ord`) |
| `class_subjects` | Which subject is offered in which class (`class_id, subject_id`) |
| `teacher_assignments` | `teacher_id, subject_id, class_id, arm_id` (NULL = whole class), `session_id`. Partial unique identity index (migration 003) |
| `form_teachers` | Class-teacher per `(session_id, class_id, arm_id)` — writes the teacher comment |
| `students` | `admission_no` unique, `full_name`, `dob`, `gender`, `class_id`, `arm_id`, `guardian_name/phone/email`, `address`, `status` (active/left/graduated), `photo BYTEA` + `photo_mime` (photos live in the DB — there is no public bucket), `is_demo` |
| `enrollments` | One row per student per session (`student_id, session_id, class_id, arm_id`) — the historical record of where each student sat |
| `scores` | `student_id, subject_id, term_id, ca1, ca2, exam`, `submitted`/`submitted_by`/`submitted_at`, `entered_by`, `updated_at`; UNIQUE `(student_id, subject_id, term_id)` |
| `score_audit` | Every score entry/edit/submit: `actor_id, actor_role, action (enter/edit/submit), old_values, new_values, at` |
| `grading_scales` + `grade_bands` | `grading_scales.is_default`; bands `(min_mark, max_mark, grade, remark)`. Default WAEC-style scale as in the spec |
| `attendance` | `student_id, term_id, day DATE, status ∈ present·absent·late·excused, recorded_by`; UNIQUE `(student_id, term_id, day)` |
| `rating_items` | Affective (7): Punctuality, Neatness, Attentiveness, Honesty, Cooperation, Self-control, Responsibility; Psychomotor (6): Handwriting, Sports, Drawing, Practical skills, Verbal fluency, Creativity — `domain` ∈ `affective·psychomotor`, `ord` |
| `behaviour` | `student_id, term_id, domain, item_id, rating 1–5, assessed_by, assessed_at`; UNIQUE `(student_id, term_id, item_id)` |
| `result_pins` | `pin_hash` UNIQUE = `sha256('aec-pin:' + PIN)`; optionally scoped to `student_id`/`session_id`/`term_id`; `batch`, `active`, `uses`, `last_used_at`, `created_by`. **The plain PIN is never stored** — it is returned once in the generate response for printing |
| `check_attempts` | Public result-check attempts (`admission_no, ip, ok, at`) for the 10-per-10-minutes IP rate limit |
| `result_approvals` | Workflow state per `(student_id, term_id)`: `status ∈ draft·submitted·returned·approved·published`; `teacher_comment`, `principal_comment`, `return_reason`; who/when for submit, review and publish. UNIQUE `(student_id, term_id)` |
| `audit_log` | `actor_id, actor, role, action, entity, entity_id, detail JSONB, reason, ip, at` — the reason column arrives in migration 004 |
| `settings` | JSONB key/value: `school` (name, motto, address, phone, email), `assessment` ({ca1:10, ca2:30, exam:60}), `rating_scale` ({max:5, labels}) |

> `published_results` from the spec is deliberately represented by
> `result_approvals.status = 'published'` + the publish audit row, rather than a
> duplicate table — one source of truth for "is this published", and the
> portal query is a single indexed lookup.

## Workflow states

```
        teacher saves scores                 teacher presses Submit
 draft ────────────────────────► (scores saved) ──────────────────────► submitted
                                                                            │
               ┌────────────────────────  principal Approve  ◄──────────────┤
               │                                                           │ principal Return (+reason)
               ▼                                                           ▼
           approved                                                      returned ──► teacher edits & resubmits
               │
               │ registrar Publish
               ▼
           published   ── registrar Reopen (+reason; audited) ──► returned
```

- A class/arm/term is **locked** to teachers as soon as any approval row for
  it is `approved` or `published` (HTTP 423).
- The **public portal** only ever serves `status = 'published'` cards.
- Every transition writes an `audit_log` row (with `reason` for return/reopen).

## Security model

- **RLS** is enabled on every table in `app` with **no policies**, and schema
  access is revoked from `PUBLIC`, `anon` and `authenticated`. The API is the
  only door: it connects as the table-owner role, which bypasses RLS, and
  enforces RBAC in Express (`requireAuth`, `requireRole`). Anything that
  reaches Supabase's REST API directly gets nothing.
- **Passwords**: bcrypt (cost 11). Never logged.
- **PINs**: SHA-256 with an `aec-pin:` prefix; lookup is by hash equality;
  PINs are scoped to a student and/or term when generated so a PIN for one
  student cannot open another's result (tested).
- **Sessions**: random 256-bit token in an `HttpOnly`, `SameSite=Lax`,
  `Secure` (when the request is HTTPS) cookie, 7-day expiry; only the
  token's SHA-256 hash is stored.
- **Photos**: `BYTEA` inside `students`, served through an authenticated
  route (`/api/admin/students/:id/photo`, `/api/results/report-card/:id`)
  and only to permitted roles. The public portal returns the photo only after
  a valid PIN + published result.
- **Rate limits**: login (10 failed / 15 min per IP — set in
  `server/routes/auth.js`), public check (12 failed / 10 min per IP), PIN
  generation is admin-only.

## Backup & restore

```bash
DATABASE_URL='postgresql://…' npm run backup
# → backups/aec-backup-YYYYMMDDHHMMSS.json   (every table in app.*)
```

Use Supabase's own **Database → Backups** (daily automatic, point-in-time on
paid plans) as the first line. The JSON dump is a portable second line.

**Restore** into an empty database:

1. `npm run migrate` (recreates the schema).
2. Load the dump with a small script that, for each table in dump order
   (`users, sessions, terms, classes, arms, subjects, class_subjects,
   teacher_assignments, form_teachers, students, enrollments, scores,
   score_audit, grading_scales, grade_bands, attendance, rating_items,
   behaviour, result_pins, result_approvals, audit_log, settings`),
   `INSERT`s rows with generated columns omitted and then
   `setval(pg_get_serial_sequence(...))` for each sequence.
3. Photos are included base64 as JSON strings — convert back to `BYTEA`
   with `decode($1,'base64')`.

For a fast restore of a *whole cluster*, prefer Supabase's backup restore or
`pg_dump --schema=app` / `psql` if you have direct psql access.
