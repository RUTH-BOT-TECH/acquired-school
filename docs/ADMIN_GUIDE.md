# Administrator & user guide

A plain-language walkthrough for the four roles:
**Super Administrator**, **Principal**, **Teacher**, and the
**Parent/Student result portal**.

Everything is at one address with one sign-in page: **`/login`**.
Staff sign in with a **username + password**. Parents and students do not have
accounts — they use the public **Check Result** page.

---

## 1. Super Administrator (the registrar / school office)

The super admin sees the full sidebar: Overview, Students, Teachers,
Structure, Sessions, Results, Broadsheet, Grading, Analytics, PINs,
Settings.

### Overview
Totals at a glance — students, teachers, classes, subjects, how many results
are published vs pending, the current session/term, and recent activity.

### Students
- **Register a student** — *Students → Add student*: full name, gender, date of
  birth, class + arm, guardian name/phone/email, address, optional passport
  photo (JPG or PNG — it is shrunk in the browser before upload and stored in
  the database, never in a public bucket).
- **Admission number** is generated automatically (`ACQ-2026-0001` style) —
  or type your own; it must be unique.
- **Search/filter** by name, admission number, class, status. Pages are
  paginated for large lists.
- **Bulk import** — *Students → Import*: download the Excel template, fill a
  row per student (name, gender, DOB, class, arm, guardian …), upload. Rows are
  validated and reported (created / skipped / errors). Column headers are in
  the template.
- **Edit** a student from their row; upload/replace passport photo; mark a
  student `left` or `graduated` (they leave the active rolls and result
  lists but history is kept).
- **Print** the student list, or **download** it as Excel from the same screen.

### Teachers
- *Teachers → Add teacher*: full name, username (3–30 letters/numbers/dots/
  dashes), initial password (leave blank and one is generated and shown once).
  New accounts are flagged to change their password at first sign-in.
- **Assign subjects** — pick the teacher, the class, the subject (and an arm
  if you want to restrict them to one arm; leave arm blank = the whole class).
  A teacher sees **only** their assigned class/subject pairs when entering
  scores.
- **Form teacher** — click **Form teacher** on a teacher's card to choose the
  class + arm they write the class-teacher comment for. The assignment shows
  as a green badge on the teacher's card and can be cleared there too.
- Deactivate a teacher (account disabled) or delete.

### Structure
- **Classes** — Basic 1–6, JSS 1–3, SS 1–3 are pre-created. Add arms (A, B,
  C…) per class; rename or re-order classes.
- **Subjects** — 21 subjects are pre-loaded. Add more, and **toggle** which
  subjects each class offers (this drives what teachers can score and what
  appears on the report card).

### Sessions
- Create a session (e.g. `2027/2028`) with start/end dates and its three
  terms: each term has opening date, closing date and **next-term resumption
  date** (the resumption date prints on the report card).
- Mark one term **current** — new score entries, attendance and PIN defaults
  use it.
- **Archive** old sessions; they stay viewable in history.

### Results (the approval workflow)
Results move through: *teacher enters / submits → principal approves (or
returns) → you publish*.

- **Results** lists each class/arm for a term with progress counts
  (students, submitted, approved, published).
- **Publish** a class that the principal has approved — only then does it
  appear on the public portal. `published` is locked to teachers.
- **Reopen** a published class to correct it — you must give a reason (it
  goes into the audit log). Re-opening returns the class to the teacher,
  unlocks its scores, and hides it from the portal until re-published.
- **Return** a submitted class to the teacher with a reason (the principal
  can also do this).

### Broadsheet
Pick class, arm, term. The grid shows every student × every subject with
totals, averages, grades and positions, plus class averages per subject.
**Print** (A4 landscape), **Excel** (`.xlsx`), or **PDF**.

### Grading
- **Assessment maxima** — CA1, CA2, Exam (default 10 / 30 / 60 = 100). Scores above
  the max are rejected at entry.
- **Grading scale** — default 80–100 A Excellent · 70–79 B Very Good ·
  60–69 C Good · 50–59 D Pass · 40–49 E Fair · 0–39 F Fail. Edit band
  boundaries, grades and remarks; add/remove bands. Changes apply to all
  subsequent calculations (positions/averages are computed live).

### Analytics *(management only: super admin + principal)*
School-wide average, class averages bar chart, subject performance (weakest
first), best students, students needing support (below-pass average),
attendance statistics, and a term-over-term comparison.

### PINs
- **Generate** result PINs for one student or a whole class/arm for a term.
  The plain PINs are **shown once** in a list you can print — they are stored
  only as hashes and can never be recovered.
- Format `XXXX-XXXX-XXXX`. Each PIN is scoped to its student (and term when
  given), so it cannot open anyone else's result.
- **Revoke** a PIN if it leaks; the list shows active/revoked, uses, last use.

### Settings (super administrator)
- **School details** — school name, motto (*BUILDING NEW GENERATION*),
  address, phone, email. They appear on the report card PDF, the header and
  the portal.
- **Assessment breakdown** — the maximum marks for First CA, Second CA and
  Exam (default 10 / 30 / 60 = 100). Teacher score entry is validated against
  these.
- **Change my password** — any signed-in staff member can change their own
  password from their **Account** page (principal and teachers see the same
  page without the school settings).

---

## 2. Principal

- Same Results screen as the admin (for reviewing), but **cannot publish** —
  only the registrar publishes.
- **Approve** a submitted class → it is ready for publishing.
- **Return** a class to the teacher with a reason if something is wrong.
- Analytics and the broadsheet are available.
- Can view students list (read) and teachers list.

## 3. Teacher

- Sidebar is limited to **My classes** and the assigned subjects.
- Pick a class + subject + term. The score sheet lists every active student in
  the class (name, admission number, photo) with **CA1 / CA2 / Exam** inputs.
  - Enter marks; **Enter** moves to the next student, **Tab** across columns.
  - Out-of-range marks are flagged immediately and blocked by the server.
  - **Save draft** any time; nothing is final until you submit.
  - **Submit for approval** sends the subject sheet to the principal.
  - Once the principal approves/publishes, the sheet is **locked** — ask for it
    to be reopened.
  - **Change history** (per score row) shows who changed what and when.
- **Attendance** — pick class + date; mark present / absent / late / excused;
  save. Term totals appear on the report card.
- **Behaviour** — for each student rate all 13 items (7 affective, 6
  psychomotor) 1–5; save.
- **Class Comments** — form teachers write the class-teacher comment for each
  student in the class arm they are form teacher of (locked once the principal
  approves or results are published).
- **Account** — change your own password.
- **My classes** shows the classes you are assigned to and their status.

## 4. Parents and students — the result portal

No account needed. On the landing page → **Check Result**:

1. **Admission number** (e.g. `ACQ-2026-1021D`)
2. **Result PIN** (from the school — `XXXX-XXXX-XXXX`)
3. **Session** and **Term**

A valid, **published** result opens a card with the student's photo, biodata,
subject rows (CAs, exam, total, grade, remark), average, position, attendance,
teacher and principal comments and ratings — and a **Download Report Card
PDF** button (A4, one PDF per student).

Wrong details show a generic message (so the page can't be used to probe which
admission numbers exist); after 12 failed attempts from one IP it pauses for
10 minutes. If a class has not been published yet, it simply says the details
don't match — publish the class first.

## 5. Day-to-day term cycle (cheat sheet)

1. Start of term: admin confirms session/term, registers students.
2. Teachers enter CA and exam scores as they come; drafts are fine.
3. End of term: each teacher **submits** their subjects; form teachers write
   comments; behaviour + attendance completed.
4. Principal reviews → **approves** (or returns for correction).
5. Registrar **publishes**; generates PINs → prints and distributes them.
6. Parents check results online / download report card PDFs.
7. Corrections: registrar **reopens** (reason required, audited) → fix →
   approve → re-publish.
