import { jsPDF } from 'jspdf';

/* -------------------------------------------------------------------------
   Report card PDF — A4 portrait, generated in the browser from the same
   JSON the screen shows, so screen and paper can never disagree.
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
  school: { name?: string; motto?: string; address?: string };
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
}

const NAVY: [number, number, number] = [11, 52, 98];
const BLUE: [number, number, number] = [11, 92, 171];
const INK: [number, number, number] = [19, 18, 18];
const MUTED: [number, number, number] = [107, 107, 107];
const LINE: [number, number, number] = [201, 200, 200];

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

export async function buildReportCardPdf(card: CardData, opts: { logoUrl?: string; download?: boolean } = {}) {
  const logoUrl = opts.logoUrl || '/img/logo.png';
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, H = 297, M = 11;
  let y = 0;

  const [logo, photo] = await Promise.all([
    loadImg(logoUrl),
    card.photo_data_url ? loadImg(card.photo_data_url) : Promise.resolve(null),
  ]);

  // ----------------------------------------------------------------- header
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, W, 34, 'F');
  doc.setFillColor(...BLUE);
  doc.rect(0, 34, W, 1.4, 'F');
  if (logo) doc.addImage(logo, 'PNG', M, 5, 24, 24);
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15.5);
  doc.text((card.school.name || 'ACQUIRED EDUCATIONAL CONSULT').toUpperCase(), W / 2, 14, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.6);
  doc.text((card.school.motto || 'BUILDING NEW GENERATION').toUpperCase(), W / 2, 20.5, { align: 'center' });
  doc.setFontSize(7.6);
  doc.text(`${card.school.address || 'Lagos, Nigeria'}   •   TERMLY REPORT CARD`, W / 2, 26.5, { align: 'center' });
  y = 41;

  // ------------------------------------------------------------ student box
  const boxH = 30;
  doc.setDrawColor(...LINE); doc.setLineWidth(0.25);
  doc.roundedRect(M, y, W - 2 * M, boxH, 1.5, 1.5, 'S');
  // photo
  if (photo) {
    doc.addImage(photo, 'JPEG', M + 2.2, y + 2.2, 22, 25.6);
  } else {
    doc.setFillColor(243, 243, 242);
    doc.rect(M + 2.2, y + 2.2, 22, 25.6, 'F');
    doc.setTextColor(...MUTED); doc.setFontSize(6.5);
    doc.text('NO PHOTO', M + 13.2, y + 15.5, { align: 'center' });
  }
  doc.setDrawColor(...LINE);
  doc.rect(M + 2.2, y + 2.2, 22, 25.6, 'S');

  const sx = M + 29;
  doc.setTextColor(...MUTED); doc.setFontSize(6.6); doc.setFont('helvetica', 'bold');
  doc.text('STUDENT', sx, y + 5.4);
  doc.setTextColor(...INK); doc.setFontSize(12.4);
  doc.text(card.student.full_name.toUpperCase(), sx, y + 11.6);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.2); doc.setTextColor(...INK);
  const sex = card.student.gender ? card.student.gender[0].toUpperCase() + card.student.gender.slice(1) : '—';
  doc.text(`Admission No: ${card.student.admission_no}`, sx, y + 18);
  doc.text(`Class: ${card.student.class_name} ${card.student.arm}`, sx + 60, y + 18);
  doc.text(`Gender: ${sex}`, sx + 60, y + 23.4);
  doc.text(`Date of Birth: ${card.student.dob ? String(card.student.dob).slice(0, 10) : '—'}`, sx, y + 23.4);
  doc.text(`Guardian: ${card.student.guardian_name || '—'}`, sx, y + 28.4);

  const rx = W - M - 2.2;
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED); doc.setFontSize(6.6);
  doc.text('SESSION', rx, y + 5.4, { align: 'right' });
  doc.setTextColor(...INK); doc.setFontSize(10);
  doc.text(card.term.session, rx, y + 10.8, { align: 'right' });
  doc.setTextColor(...MUTED); doc.setFontSize(6.6);
  doc.text('TERM', rx, y + 15.6, { align: 'right' });
  doc.setTextColor(...INK);
  doc.text(card.term.number === 1 ? 'FIRST TERM' : card.term.number === 2 ? 'SECOND TERM' : 'THIRD TERM', rx, y + 21, { align: 'right' });
  y += boxH + 3.2;

  // ----------------------------------------------------------- score table
  const cols = [
    { t: 'SUBJECT', w: 57, a: 'left' as const },
    { t: `CA1\n(${card.assessment.ca1})`, w: 17, a: 'center' as const },
    { t: `CA2\n(${card.assessment.ca2})`, w: 17, a: 'center' as const },
    { t: `EXAM\n(${card.assessment.exam})`, w: 18, a: 'center' as const },
    { t: 'TOTAL\n(100)', w: 19, a: 'center' as const },
    { t: 'GRADE', w: 17, a: 'center' as const },
    { t: 'CLASS AVG', w: 20, a: 'center' as const },
    { t: 'REMARK', w: 24, a: 'left' as const },
  ];
  doc.setFont('helvetica', 'bold'); doc.setFontSize(6.3);
  doc.setFillColor(NAVY[0], NAVY[1], NAVY[2]); doc.rect(M, y, W - 2 * M, 8.6, 'F');
  doc.setTextColor(255, 255, 255);
  let cx = M;
  for (const c of cols) {
    const lines = c.t.split('\n');
    lines.forEach((ln, i) => {
      const tx = c.a === 'center' ? cx + c.w / 2 : cx + 2;
      doc.text(ln, tx, y + 3.6 + i * 2.9, { align: c.a === 'center' ? 'center' : 'left' });
    });
    cx += c.w;
  }
  y += 8.6;

  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8);
  const rowH = 6.4;
  for (const s of card.subjects) {
    if (y + rowH > H - 42) break;
    doc.setTextColor(...INK);
    cx = M;
    const cells: (string | number | null)[] = [
      s.subject, s.ca1 ?? '–', s.ca2 ?? '–', s.exam ?? '–',
      s.total ?? '–', s.grade ?? '–', s.class_average ?? '–', s.remark ?? '–',
    ];
    cols.forEach((c, i) => {
      const val = String(cells[i]);
      const tx = c.a === 'center' ? cx + c.w / 2 : cx + 2;
      if (i === 5 && s.grade) doc.setFont('helvetica', 'bold'); else doc.setFont('helvetica', 'normal');
      if (i === 4 && s.total !== null) doc.setFont('helvetica', 'bold');
      doc.text(val, tx, y + 4.3, { align: c.a === 'center' ? 'center' : 'left' });
      cx += c.w;
    });
    y += rowH;
    doc.setDrawColor(...LINE); doc.setLineWidth(0.15);
    doc.line(M, y, W - M, y);
  }

  // summary strip
  y += 2.6;
  doc.setFillColor(247, 247, 247); doc.roundedRect(M, y, W - 2 * M, 10.6, 1.2, 1.2, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.4); doc.setTextColor(...NAVY);
  const t = card.totals;
  const items = [
    ['TOTAL', t.total !== null ? String(t.total) : '—'],
    ['AVERAGE', t.average !== null ? `${t.average}%` : '—'],
    ['POSITION', t.position ? `${ordinal(t.position)} of ${t.class_size}` : '—'],
    ['ATTENDANCE', `${card.attendance.present + card.attendance.late}/${card.attendance.days} days`],
  ];
  const step = (W - 2 * M) / items.length;
  items.forEach(([k, v], i) => {
    const tx = M + step * i + step / 2;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.2); doc.setTextColor(...MUTED);
    doc.text(k, tx, y + 4, { align: 'center' });
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...INK);
    doc.text(v, tx, y + 8.6, { align: 'center' });
  });
  y += 14;

  // ------------------------------------------- affective / psychomotor grid
  const half = (W - 2 * M - 4) / 2;
  const drawRatings = (title: string, rows: { item: string; rating: number }[], x: number) => {
    doc.setFillColor(...BLUE); doc.rect(x, y, half, 6.2, 'F');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(6.6);
    doc.text(title, x + 2, y + 4.2);
    let ry = y + 6.2;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.4);
    for (const r of rows) {
      doc.setTextColor(...INK); doc.text(r.item, x + 2, ry + 3.9);
      // rating dots
      for (let i = 1; i <= 5; i += 1) {
        const dx = x + half - 3 - (5 - i) * 4.6;
        doc.setDrawColor(...BLUE); doc.setLineWidth(0.25);
        if (i <= r.rating) { doc.setFillColor(...BLUE); doc.circle(dx, ry + 2.9, 1.15, 'F'); }
        else doc.circle(dx, ry + 2.9, 1.15, 'S');
      }
      ry += 4.7;
      doc.setDrawColor(...LINE); doc.setLineWidth(0.12); doc.line(x, ry, x + half, ry);
    }
    return ry;
  };
  const yA = drawRatings('AFFECTIVE DOMAIN', card.affective, M);
  const yP = drawRatings('PSYCHOMOTOR SKILLS', card.psychomotor, M + half + 4);
  y = Math.max(yA, yP) + 3.2;

  // --------------------------------------------------------------- comments
  const comment = (label: string, text: string | null | undefined) => {
    doc.setTextColor(...MUTED); doc.setFont('helvetica', 'bold'); doc.setFontSize(6.4);
    doc.text(label, M, y);
    doc.setDrawColor(...LINE); doc.setLineWidth(0.25);
    doc.line(M, y + 9.4, W - M, y + 9.4);
    doc.setTextColor(...INK); doc.setFont('helvetica', 'italic'); doc.setFontSize(8);
    if (text) doc.text(doc.splitTextToSize(text, W - 2 * M - 4).slice(0, 2), M + 1, y + 4.2);
    y += 13.2;
  };
  comment('CLASS TEACHER’S COMMENT', card.comments.teacher);
  comment('PRINCIPAL’S COMMENT', card.comments.principal);

  // -------------------------------------------------------------- signatures
  const sign = (label: string, x: number) => {
    doc.setDrawColor(...INK); doc.setLineWidth(0.3);
    doc.line(x, y + 8, x + 52, y + 8);
    doc.setTextColor(...MUTED); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.4);
    doc.text(label, x, y + 11.6);
  };
  sign('Class Teacher', M);
  sign('Principal', W / 2 - 26);
  sign('Parent / Guardian', W - M - 52);
  y += 15.5;

  doc.setFillColor(...NAVY); doc.rect(0, H - 8.5, W, 8.5, 'F');
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.4);
  const resumption = card.term.next_resumption ? `Next term begins ${String(card.term.next_resumption).slice(0, 10)}` : 'Next term resumption date to be announced';
  doc.text(`${resumption}   •   Generated ${new Date().toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' })}`, W / 2, H - 3.4, { align: 'center' });

  const filename = `${card.student.admission_no}-${card.term.session.replace('/', '-')}-term${card.term.number}.pdf`;
  if (opts.download !== false) doc.save(filename);
  return doc;
}
