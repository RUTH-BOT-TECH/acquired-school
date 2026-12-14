'use strict';

/**
 * Academic calculation engine.
 *
 * Pure functions only — no database, no Express. The same code decides what a
 * report card says, so everything here is unit-tested.
 */

/** Round to 2 dp without floating-point dust. */
function r2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function isBlank(v) {
  return v === null || v === undefined || v === '';
}

/**
 * Total of the three components. Returns null when nothing has been entered,
 * otherwise the sum of whatever has been entered.
 */
function totalScore(ca1, ca2, exam) {
  if (isBlank(ca1) && isBlank(ca2) && isBlank(exam)) return null;
  return r2(Number(ca1 || 0) + Number(ca2 || 0) + Number(exam || 0));
}

/**
 * Grade + remark for a total, from bands like
 *   [{min_mark: 80, max_mark: 100, grade: 'A', remark: 'Excellent'}, …]
 * A total takes the grade of the highest band whose minimum it reaches, so a
 * decimal total like 79.5 lands in the 70–79 band instead of falling through
 * the gap between whole-number bands. Bands are matched high-to-low so
 * overlapping misconfiguration can't hide. Totals below the lowest band still
 * fall to that band.
 */
function gradeFor(total, bands) {
  if (total === null) return { grade: null, remark: null };
  const sorted = [...bands].sort((a, b) => Number(b.min_mark) - Number(a.min_mark));
  for (const b of sorted) {
    if (total >= Number(b.min_mark)) {
      return { grade: b.grade, remark: b.remark };
    }
  }
  const lowest = sorted[sorted.length - 1];
  if (lowest) return { grade: lowest.grade, remark: lowest.remark };
  return { grade: null, remark: null };
}

/**
 * Validate one component against its maximum. Returns an error string or null.
 */
function validateComponent(value, max, label) {
  if (isBlank(value)) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return `${label} must be a number`;
  if (n < 0) return `${label} cannot be negative`;
  if (n > max) return `${label} cannot exceed ${max}`;
  if (Math.round(n * 100) !== n * 100) return `${label} allows at most 2 decimal places`;
  return null;
}

/**
 * Competition ranking on averages.
 *
 *   input:  [{ key, average }]   (average may be null for "no scores yet")
 *   output: Map key → { position, tied }
 *
 * Rules, stated on the report card as well:
 *   - higher average ranks first
 *   - equal averages share a position (1, 2, 2, 4 — never 1, 2, 2, 3)
 *   - students with no scores get no position
 */
function rankByAverage(rows, keyFn = (r) => r.key ?? r.student_id) {
  const withScores = rows
    .map((r) => ({ key: keyFn(r), avg: r.average === null || r.average === undefined ? null : Number(r.average) }))
    .filter((r) => r.avg !== null && Number.isFinite(r.avg));

  const counts = new Map();
  for (const r of withScores) {
    const k = r.avg.toFixed(4);
    counts.set(k, (counts.get(k) || 0) + 1);
  }

  const sorted = [...withScores].sort((a, b) => b.avg - a.avg);
  const out = new Map();
  let lastAvg = null;
  let lastPos = 0;
  sorted.forEach((r, i) => {
    const k = r.avg.toFixed(4);
    const pos = lastAvg !== null && k === lastAvg ? lastPos : i + 1;
    lastAvg = k;
    lastPos = pos;
    out.set(r.key, { position: pos, tied: counts.get(k) > 1 });
  });
  return out;
}

/** Mean of the non-null totals; null when there are none. */
function averageOf(totals) {
  const nums = totals.filter((t) => t !== null && Number.isFinite(Number(t))).map(Number);
  if (!nums.length) return null;
  return r2(nums.reduce((a, b) => a + b, 0) / nums.length);
}

/** Human ordinal for a position. */
function ordinal(n) {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

/**
 * Attendance summary from rows like [{status:'present'}, …].
 */
function attendanceSummary(rows) {
  const s = { present: 0, absent: 0, late: 0, excused: 0, days: rows.length, percent: null };
  for (const r of rows) {
    if (r.status in s) s[r.status] += 1;
  }
  if (s.days > 0) {
    s.percent = r2(((s.present + s.late) / s.days) * 100);
  }
  return s;
}

module.exports = {
  r2,
  totalScore,
  gradeFor,
  validateComponent,
  rankByAverage,
  averageOf,
  ordinal,
  attendanceSummary,
};
