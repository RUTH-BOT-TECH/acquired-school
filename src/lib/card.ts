import { jsPDF } from 'jspdf';

/* -------------------------------------------------------------------------
   Report card PDF — A4 portrait, generated in the browser from the same
   JSON the screen shows, so screen and paper can never disagree.

   Design: clean white sheet, thin geometric chevron bands top & bottom,
   large "REPORT CARD" wordmark, boxed info grid, ruled score table,
   grading-scale + summary panels, behaviour ratings, comments and
   signatures. Palette is the school's: navy #0b3f76, blue #0b5cab and
   sky #7cb8f0 on white.
   ------------------------------------------------------------------------- */

export interface CardSubject {
  subject: string;
  ca1: number | null;
  ca2: number | null;
  exam: number | null;
  total: number | null;
  grade: string | null;
  remark: string | null;
  class_average: number | null;
}
export interface CardData {
  school: { name?: string; motto?: string; address?: string; phone?: string; email?: string };
  assessment: { ca1: number; ca2: number; exam: number };
  rating_scale: { max: number; labels?: Record<string, string> };
  student: {
    full_name: string; admission_no: string; dob?: string | null; gender?: string | null;
    class_name: string; arm: string; guardian_name?: string | null; has_photo?: boolean;
  };
  term: { number: number; session: string; next_resumption?: string | null };
  subjects: CardSubject[];
  totals: { total: number | null; average: number | null; position: number | null; tied: boolean; class_size: number };
  attendance: { present: number; absent: number; late: number; excused: number; days: number; percent: number | null };
  affective: { item: string; rating: number }[];
  psychomotor: { item: string; rating: number }[];
  comments: { teacher?: string | null; principal?: string | null };
  status?: string;
  photo_data_url?: string | null;
  bands?: { min_mark: number; max_mark: number; grade: string; remark: string }[];
  class_teacher?: string | null;
}

type RGB = [number, number, number];
const NAVY: RGB = [11, 63, 118];
const BLUE: RGB = [11, 92, 171];
const SKY: RGB = [124, 184, 240];
const INK: RGB = [19, 18, 18];
const MUTED: RGB = [107, 107, 107];
const LINE: RGB = [201, 200, 200];
const PALE: RGB = [240, 245, 251];
const BG: RGB = [247, 247, 247];
const GOOD: RGB = [6, 118, 71];
const WARN: RGB = [180, 83, 9];
const BAD: RGB = [217, 45, 32];
const WHITE: RGB = [255, 255, 255];

const FALLBACK_BANDS = [
  { min_mark: 80, max_mark: 100, grade: 'A', remark: 'Excellent' },
  { min_mark: 70, max_mark: 79, grade: 'B', remark: 'Very Good' },
  { min_mark: 60, max_mark: 69, grade: 'C', remark: 'Good' },
  { min_mark: 50, max_mark: 59, grade: 'D', remark: 'Pass' },
  { min_mark: 40, max_mark: 49, grade: 'E', remark: 'Fair' },
  { min_mark: 0, max_mark: 39, grade: 'F', remark: 'Fail' },
];

function ordinal(n: number) {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  switch (n % 10) { case 1: return `${n}st`; case 2: return `${n}nd`; case 3: return `${n}rd`; default: return `${n}th`; }
}

/** Loads an <img> as a promise (for the logo / student photo). */
function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function fmtLongDate(v?: string | null) {
  if (!v) return null;
  const d = new Date(String(v).slice(0, 10) + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return String(v).slice(0, 10);
  return d.toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function gradeColor(grade: string | null): RGB {
  if (!grade) return INK;
  const g = grade.toUpperCase();
  if (g.startsWith('A')) return GOOD;
  if (g.startsWith('B') || g.startsWith('C')) return BLUE;
  if (g.startsWith('D') || g.startsWith('E')) return WARN;
  return BAD;
}

export async function buildReportCardPdf(card: CardData, opts: { logoUrl?: string; download?: boolean } = {}) {
  const logoUrl = opts.logoUrl || '/img/logo.png';
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, H = 297, M = 11;
  let y = 0;

  const [logo, photo] = await Promise.all([
    loadImg(logoUrl),
    card.photo_data_url ? loadImg(card.photo_data_url) : Promise.resolve(null),
  ]);

  /* ------------------------------------------------------- decoration */

  // A row of right-pointing chevrons across the full width.
  const chevrons = (yTop: number, h: number, colors: RGB[]) => {
    doc.setFillColor(...NAVY);
    doc.rect(0, yTop, W, h, 'F');
    const cw = h * 1.55; // chevron cell width
    const gap = cw * 0.32;
    let x = -cw * 0.4;
    let i = 0;
    // alternate colours; skip here-and-there for rhythm
    const seq = colors;
    while (x < W + cw) {
      const c = seq[i % seq.length];
      if (c) {
        doc.setFillColor(...c);
        const mid = yTop + h / 2;
        doc.triangle(x, yTop + h * 0.16, x + cw * 0.62, mid, x, yTop + h * 0.84, 'F');
        doc.triangle(x + cw * 0.62, mid, x + cw * 0.30, yTop + h * 0.16, x + cw * 0.30, yTop + h * 0.84, 'F');
      }
      x += cw * 0.74 + gap;
      i += 1;
    }
  };

  const topBand = () => { chevrons(0, 8, [BLUE, SKY, BLUE, WHITE, BLUE, SKY, BLUE, WHITE]); };
  const bottomBand = () => { chevrons(H - 7, 7, [SKY, BLUE, WHITE, BLUE, SKY, BLUE, WHITE, BLUE]); };
  topBand();
  bottomBand();

  /* ---------------------------------------------------------- header */

  if (logo) doc.addImage(logo, 'PNG', M, 12, 25, 25);
  const titleX = logo ? M + 30 : M;
  doc.setTextColor(...NAVY);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(25);
  doc.text('REPORT CARD', titleX, 22.5);
  doc.setFontSize(11.5);
  doc.text((card.school.name || 'ACQUIRED EDUCATIONAL CONSULT').toUpperCase(), titleX + 0.4, 29.6);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.4); doc.setTextColor(...MUTED);
  doc.text(
    `${card.school.motto || 'BUILDING NEW GENERATION'}   •   ${card.school.address || 'Lagos, Nigeria'}`,
    titleX + 0.4, 34.2
  );
  // right-hand tag
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7.2); doc.setTextColor(...BLUE);
  doc.text(card.term.session, W - M, 16.5, { align: 'right' });
  doc.setFontSize(9.6); doc.setTextColor(...NAVY);
  const termWord = card.term.number === 1 ? 'FIRST TERM' : card.term.number === 2 ? 'SECOND TERM' : 'THIRD TERM';
  doc.text(termWord, W - M, 21.6, { align: 'right' });
  doc.setDrawColor(...LINE); doc.setLineWidth(0.3);
  doc.line(M, 38.5, W - M, 38.5);

  /* ------------------------------------------------------ info grid */

  y = 42.5;
  const photoW = 21, photoH = 26;
  const photoX = W - M - photoW;
  const infoRight = photoX - 4; // info fields stop here

  const field = (label: string, value: string, x: number, w: number, yy: number) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.1); doc.setTextColor(...MUTED);
    doc.text(label.toUpperCase(), x, yy);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.3); doc.setTextColor(...INK);
    doc.text(doc.splitTextToSize(value || '—', w)[0], x, yy + 4.6);
    doc.setDrawColor(...LINE); doc.setLineWidth(0.2);
    doc.line(x, yy + 6.4, x + w, yy + 6.4);
  };

  const colW = (infoRight - M - 5) / 2;
  const c2x = M + colW + 5;
  const rStep = 9.6;
  field('Student Name', card.student.full_name.toUpperCase(), M, colW, y);
  field('Admission No', card.student.admission_no, c2x, colW, y);
  field('Level & Section', `${card.student.class_name} ${card.student.arm}`, M, colW, y + rStep);
  field('Class Teacher', card.class_teacher || '—', c2x, colW, y + rStep);
  field('Academic Session', card.term.session, M, colW, y + 2 * rStep);
  field('Date of Birth / Sex', `${card.student.dob ? String(card.student.dob).slice(0, 10) : '—'} / ${card.student.gender ? card.student.gender[0].toUpperCase() + card.student.gender.slice(1) : '—'}`, c2x, colW, y + 2 * rStep);

  // photo
  doc.setFillColor(...BG);
  doc.rect(photoX, y - 1, photoW, photoH, 'F');
  if (photo) {
    doc.addImage(photo, 'JPEG', photoX, y - 1, photoW, photoH);
  } else {
    doc.setTextColor(...MUTED); doc.setFont('helvetica', 'bold'); doc.setFontSize(6.4);
    doc.text('PASSPORT', photoX + photoW / 2, y + photoH / 2 + 0.5, { align: 'center' });
  }
  doc.setDrawColor(...LINE); doc.setLineWidth(0.25);
  doc.rect(photoX, y - 1, photoW, photoH, 'S');

  y += 3 * rStep + 3.4;

  /* ---------------------------------------------------- score table */

  const cols = [
    { t: ['SUBJECT'], w: 52, a: 'left' as const },
    { t: ['CA1', `(${card.assessment.ca1})`], w: 14, a: 'center' as const },
    { t: ['CA2', `(${card.assessment.ca2})`], w: 14, a: 'center' as const },
    { t: ['EXAM', `(${card.assessment.exam})`], w: 15, a: 'center' as const },
    { t: ['TOTAL', '(100)'], w: 16, a: 'center' as const },
    { t: ['GRADE'], w: 14, a: 'center' as const },
    { t: ['CLASS', 'AVG'], w: 16, a: 'center' as const },
    { t: ['REMARK'], w: 47, a: 'left' as const },
  ];
  const tw = cols.reduce((s, c) => s + c.w, 0); // 188
  const headH = 9.6;
  const rowH = 5.8;

  const drawHead = () => {
    doc.setFillColor(...NAVY);
    doc.rect(M, y, tw, headH, 'F');
    doc.setTextColor(...WHITE); doc.setFont('helvetica', 'bold'); doc.setFontSize(6.3);
    let cx = M;
    for (const c of cols) {
      c.t.forEach((ln, i) => {
        const tx = c.a === 'center' ? cx + c.w / 2 : cx + 2.4;
        doc.text(ln, tx, y + 4.0 + i * 2.9, { align: c.a === 'center' ? 'center' : 'left' });
      });
      cx += c.w;
    }
    y += headH;
  };

  drawHead();

  const contTop = () => {
    doc.addPage();
    topBand();
    bottomBand();
    doc.setTextColor(...NAVY); doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
    doc.text(`${(card.school.name || 'ACQUIRED EDUCATIONAL CONSULT').toUpperCase()}  —  REPORT CARD (CONTINUED)`, M, 15);
    doc.setDrawColor(...LINE); doc.setLineWidth(0.3); doc.line(M, 17.5, W - M, 17.5);
    y = 21;
  };

  doc.setLineWidth(0.15);
  const drawGridLines = (rowTop: number, h: number) => {
    doc.setDrawColor(...LINE);
    let vx = M;
    doc.line(M, rowTop + h, W - M, rowTop + h);
    for (let i = 0; i < cols.length - 1; i += 1) {
      vx += cols[i].w;
      doc.line(vx, rowTop, vx, rowTop + h);
    }
  };

  let rowIdx = 0;
  for (const s of card.subjects) {
    if (y + rowH > H - 24) contTop();
    if (rowIdx % 2 === 1) {
      doc.setFillColor(...PALE);
      doc.rect(M, y, tw, rowH, 'F');
    }
    const cells: string[] = [
      s.subject,
      s.ca1 === null || s.ca1 === undefined ? '–' : String(s.ca1),
      s.ca2 === null || s.ca2 === undefined ? '–' : String(s.ca2),
      s.exam === null || s.exam === undefined ? '–' : String(s.exam),
      s.total === null || s.total === undefined ? '–' : String(s.total),
      s.grade || '–',
      s.class_average === null || s.class_average === undefined ? '–' : String(s.class_average),
      s.remark || '–',
    ];
    let cx = M;
    cols.forEach((c, i) => {
      const tx = c.a === 'center' ? cx + c.w / 2 : cx + 2.4;
      if (i === 4) { doc.setFont('helvetica', 'bold'); doc.setTextColor(...INK); }
      else if (i === 5) { doc.setFont('helvetica', 'bold'); doc.setTextColor(...gradeColor(s.grade)); }
      else if (i === 0) { doc.setFont('helvetica', 'normal'); doc.setTextColor(...INK); }
      else if (i === 7) { doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED); }
      else { doc.setFont('helvetica', 'normal'); doc.setTextColor(...INK); }
      doc.setFontSize(7.7);
      doc.text(cells[i], tx, y + rowH - 1.9, { align: c.a === 'center' ? 'center' : 'left' });
      cx += c.w;
    });
    drawGridLines(y, rowH);
    y += rowH;
    rowIdx += 1;
  }
  // outer border around the table block (only lines for the visible part)
  doc.setDrawColor(...LINE); doc.setLineWidth(0.25);

  y += 4.5;

  /* ----------------------------------------- grading scale + summary */

  const blockNeed = 44;
  if (y + blockNeed > H - 16) contTop();

  const bands = (card.bands && card.bands.length ? card.bands : FALLBACK_BANDS)
    .slice().sort((a, b) => b.min_mark - a.min_mark);
  const gap = 4;
  const halfW = (W - 2 * M - gap) / 2;

  const sectionBar = (title: string, x: number, w: number, yy: number) => {
    doc.setFillColor(...NAVY);
    doc.rect(x, yy, w, 6.0, 'F');
    doc.setTextColor(...WHITE); doc.setFont('helvetica', 'bold'); doc.setFontSize(6.8);
    doc.text(title, x + 2.2, yy + 4.1);
  };

  // -- left: grading scale
  const scaleY = y;
  sectionBar('GRADING SCALE', M, halfW, scaleY);
  const perCol = Math.ceil(bands.length / 2);
  let sy = scaleY + 6.0 + 4.2;
  bands.forEach((b, i) => {
    const col = Math.floor(i / perCol);
    const row = i % perCol;
    const x = M + 2 + col * (halfW / 2);
    const yy = sy + row * 4.6;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.2); doc.setTextColor(...gradeColor(b.grade));
    doc.text(b.grade, x, yy);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...INK);
    doc.text(`${b.min_mark} – ${b.max_mark}`, x + 6.5, yy);
    doc.setTextColor(...MUTED);
    doc.text(b.remark, x + 24, yy);
  });
  const scaleBottom = sy + (perCol - 1) * 4.6 + 2.6;
  doc.setDrawColor(...LINE); doc.setLineWidth(0.25);
  doc.rect(M, scaleY, halfW, scaleBottom - scaleY, 'S');

  // -- right: performance summary
  const sumX = M + halfW + gap;
  sectionBar('PERFORMANCE SUMMARY', sumX, halfW, scaleY);
  const t = card.totals;
  const tiles: [string, string][] = [
    ['TOTAL SCORE', t.total !== null ? String(t.total) : '—'],
    ['AVERAGE', t.average !== null ? `${t.average}%` : '—'],
    ['POSITION', t.position ? `${ordinal(t.position)} of ${t.class_size}` : '—'],
    ['ATTENDANCE', card.attendance.percent !== null && card.attendance.percent !== undefined ? `${card.attendance.percent}%` : '—'],
  ];
  const tileGap = 2;
  const tileW = (halfW - tileGap * 3) / 2;
  const tileH = 11.2;
  let ty = scaleY + 6.0 + 2.4;
  tiles.forEach(([k, v], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = sumX + tileGap + col * (tileW + tileGap);
    const yy = ty + row * (tileH + tileGap);
    doc.setFillColor(...BG);
    doc.roundedRect(x, yy, tileW, tileH, 1, 1, 'F');
    doc.setTextColor(...MUTED); doc.setFont('helvetica', 'normal'); doc.setFontSize(5.6);
    doc.text(k, x + tileW / 2, yy + 3.8, { align: 'center' });
    doc.setTextColor(...NAVY); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.4);
    doc.text(v, x + tileW / 2, yy + 8.9, { align: 'center' });
  });
  const sumBottom = ty + 2 * tileH + tileGap + 1.2;
  doc.setDrawColor(...LINE);
  doc.rect(sumX, scaleY, halfW, Math.max(sumBottom, scaleBottom) - scaleY, 'S');

  y = Math.max(scaleBottom, sumBottom) + 4.5;

  /* --------------------------------------- affective / psychomotor */

  const ratingNeeded = 6.0 + Math.max(card.affective.length, card.psychomotor.length, 1) * 4.6 + 2.4;
  if (y + ratingNeeded > H - 16) contTop();

  const drawRatings = (title: string, rows: { item: string; rating: number }[], x: number, w: number) => {
    sectionBar(title, x, w, y);
    let ry = y + 6.0;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.4);
    for (const r of rows) {
      doc.setTextColor(...INK);
      doc.text(r.item, x + 2.2, ry + 3.7);
      for (let i = 1; i <= 5; i += 1) {
        const dx = x + w - 3.2 - (5 - i) * 4.4;
        if (i <= r.rating) { doc.setFillColor(...BLUE); doc.circle(dx, ry + 2.7, 1.05, 'F'); }
        else { doc.setDrawColor(...BLUE); doc.setLineWidth(0.22); doc.circle(dx, ry + 2.7, 1.05, 'S'); }
      }
      ry += 4.6;
      doc.setDrawColor(...LINE); doc.setLineWidth(0.12);
      doc.line(x, ry, x + w, ry);
    }
    doc.setDrawColor(...LINE); doc.setLineWidth(0.25);
    doc.rect(x, y, w, ry - y, 'S');
    return ry;
  };
  const yA = drawRatings('AFFECTIVE DOMAIN', card.affective, M, halfW);
  const yP = drawRatings('PSYCHOMOTOR SKILLS', card.psychomotor, M + halfW + gap, halfW);
  y = Math.max(yA, yP) + 4.5;

  /* ------------------------------------------------------- comments */

  const commentBox = (label: string, text: string | null | undefined) => {
    const lines = text ? doc.splitTextToSize(text, W - 2 * M - 6).slice(0, 2) : [];
    const boxH = 5.2 + Math.max(lines.length, 1) * 3.9 + 1.6;
    if (y + boxH + 3 > H - 18) contTop();
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.3); doc.setTextColor(...MUTED);
    doc.text(label.toUpperCase(), M, y + 2.2);
    doc.setFillColor(...BG);
    doc.roundedRect(M, y + 3.4, W - 2 * M, boxH - 3.4, 1.2, 1.2, 'F');
    if (lines.length) {
      doc.setFont('helvetica', 'italic'); doc.setFontSize(8.2); doc.setTextColor(...INK);
      lines.forEach((ln: string, i: number) => doc.text(ln, M + 2.6, y + 8.6 + i * 3.9));
    } else {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
      doc.text('—', M + 2.6, y + 8.4);
    }
    y += boxH + 2.6;
  };
  commentBox('Class Teacher’s Comment', card.comments.teacher);
  commentBox('Principal’s Comment', card.comments.principal);

  /* ----------------------------------------------------- signatures */

  if (y + 20 > H - 16) contTop();
  y += 4;
  const sigW = 50;
  const sign = (label: string, sub: string, x: number) => {
    doc.setDrawColor(...INK); doc.setLineWidth(0.35);
    doc.line(x, y + 7, x + sigW, y + 7);
    doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(6.6);
    doc.text(label, x, y + 10.4);
    doc.setTextColor(...MUTED); doc.setFont('helvetica', 'normal'); doc.setFontSize(5.9);
    doc.text(doc.splitTextToSize(sub, sigW)[0], x, y + 13.4);
  };
  sign('Class Teacher', card.class_teacher || '', M);
  sign('Principal', '', W / 2 - sigW / 2);
  sign('Parent / Guardian', card.student.guardian_name || '', W - M - sigW);
  y += 17;

  /* --------------------------------------------------------- footer */

  const resumption = fmtLongDate(card.term.next_resumption);
  const footY = Math.min(Math.max(y + 2, H - 15.5), H - 13);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7.4); doc.setTextColor(...NAVY);
  doc.text(
    resumption ? `Next term begins ${resumption}` : 'Next term resumption date will be announced',
    W / 2, footY, { align: 'center' }
  );
  doc.setFont('helvetica', 'normal'); doc.setFontSize(5.9); doc.setTextColor(...MUTED);
  doc.text(
    `Generated ${new Date().toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' })}   •   ${card.student.admission_no}`,
    W / 2, footY + 3.4, { align: 'center' }
  );

  const filename = `${card.student.admission_no}-${card.term.session.replace('/', '-')}-term${card.term.number}.pdf`;
  if (opts.download !== false) doc.save(filename);
  return doc;
}
