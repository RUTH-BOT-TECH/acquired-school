import { useState } from 'react';
import { termLabel } from '../lib/api';
import { buildReportCardPdf, type CardData } from '../lib/card';
import { ArrowLeft, Download, Printer, Loader2 } from 'lucide-react';

/* ----------------------------------------------------------- report card
   The full report sheet — used by /check (public), the admin Results page
   and the teachers' score entry. Built to print: every table cell carries a
   real borderline and the sheet keeps its colours on paper (print-sheet). */

type Band = { min_mark: number; max_mark: number; grade: string; remark: string };
const FALLBACK_BANDS: Band[] = [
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

function gradeTone(grade?: string | null) {
  if (!grade) return 'text-text';
  const g = grade.toUpperCase();
  if (g.startsWith('A')) return 'text-good';
  if (g.startsWith('B') || g.startsWith('C')) return 'text-brand';
  if (g.startsWith('D') || g.startsWith('E')) return 'text-warn';
  return 'text-bad';
}

function fezDate(v?: string | null) {
  if (!v) return null;
  const d = new Date(String(v).slice(0, 10) + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return String(v).slice(0, 10);
  return d.toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/** Decorative chevron strip — the template's signature motif. */
function Chevrons({ flip = false }: { flip?: boolean }) {
  return (
    <div className={`flex h-[9px] w-full overflow-hidden bg-brand-ink ${flip ? 'rotate-180' : ''}`} aria-hidden>
      {Array.from({ length: 30 }).map((_, i) => (
        <span
          key={i}
          className="block h-full shrink-0"
          style={{
            width: 16,
            marginLeft: -5,
            background: ['#0b5cab', '#7cb8f0', '#ffffff', '#0b5cab', '#0b3f76'][i % 5],
            clipPath: 'polygon(0 0, 62% 50%, 0 100%, 30% 100%, 92% 50%, 30% 0)',
            opacity: i % 5 === 2 ? 0.85 : 1,
          }}
        />
      ))}
    </div>
  );
}

export function ReportCardView({
  card, onBack, onDownload, pdfBusy, backLabel = 'Check another', extra,
}: {
  card: CardData & { photo_data_url?: string | null };
  onBack: () => void;
  onDownload: () => void;
  pdfBusy: boolean;
  backLabel?: string;
  extra?: React.ReactNode;
}) {
  const t = card.totals;
  const bands = (card.bands && card.bands.length ? card.bands : FALLBACK_BANDS)
    .slice().sort((a, b) => b.min_mark - a.min_mark);
  const termWord = termLabel(card.term.number).toUpperCase();

  return (
    <div className="min-h-screen bg-bg">
      <div className="no-print sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <button onClick={onBack} className="flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">
            <ArrowLeft size={15} /> {backLabel}
          </button>
          {extra}
          <div className="flex gap-2">
            <button onClick={() => window.print()} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-semibold text-text hover:border-brand hover:text-brand">
              <Printer size={15} /> Print
            </button>
            <button onClick={onDownload} disabled={pdfBusy} className="flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-deep disabled:opacity-60">
              {pdfBusy ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} Download PDF
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-3xl px-3 py-6 sm:px-4">
        <article className="print-sheet overflow-hidden rounded-2xl border border-line bg-white shadow-sm print:rounded-none print:border-0 print:shadow-none">
          <Chevrons />

          {/* masthead */}
          <div className="flex items-start gap-4 px-5 pb-4 pt-5 sm:px-8 sm:pt-6">
            <img src="/img/logo.png" alt="" className="h-16 w-16 shrink-0 rounded-full sm:h-[76px] sm:w-[76px]" />
            <div className="min-w-0 flex-1">
              <h1 className="text-[26px] font-black leading-none tracking-tight text-brand-ink sm:text-4xl">REPORT CARD</h1>
              <p className="mt-1.5 text-[13px] font-extrabold uppercase leading-snug text-brand sm:text-base">{(card.school.name || 'ACQUIRED EDUCATIONAL CONSULT').toUpperCase()}</p>
              <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{card.school.motto || 'BUILDING NEW GENERATION'}</p>
            </div>
            <div className="hidden shrink-0 text-right sm:block">
              <p className="text-[11px] font-bold tracking-wider text-brand">{card.term.session}</p>
              <p className="text-[15px] font-black text-brand-ink">{termWord}</p>
              <p className="mt-0.5 text-[10px] text-muted">{card.school.address || 'Lagos, Nigeria'}</p>
            </div>
          </div>

          <div className="border-t border-line px-5 pb-6 pt-4 sm:px-8">
            {/* info grid — labelled field boxes with real borders for printing */}
            <div className="flex flex-col gap-4 sm:flex-row">
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-2.5">
                <InfoField label="Student Name" value={card.student.full_name.toUpperCase()} wide />
                <InfoField label="Admission No" value={card.student.admission_no} />
                <InfoField label="Level & Section" value={`${card.student.class_name} ${card.student.arm}`} />
                <InfoField label="Class Teacher" value={(card as any).class_teacher || '—'} />
                <InfoField label="Academic Session" value={card.term.session} />
                <InfoField
                  label="Date of Birth / Sex"
                  value={`${card.student.dob ? String(card.student.dob).slice(0, 10) : '—'} / ${card.student.gender ? card.student.gender[0].toUpperCase() + card.student.gender.slice(1) : '—'}`}
                />
              </div>
              <div className="shrink-0 self-start">
                {card.photo_data_url ? (
                  <img src={card.photo_data_url} alt="" className="h-[104px] w-[84px] rounded-md border border-line object-cover" />
                ) : (
                  <div className="flex h-[104px] w-[84px] items-center justify-center rounded-md border border-line bg-bg text-[9px] font-bold tracking-wider text-muted">PASSPORT</div>
                )}
              </div>
            </div>

            {/* score table — full borderline grid so it prints as a proper form */}
            <div className="mt-6 overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse border border-line text-[13px]">
                <thead>
                  <tr className="bg-brand-ink text-left text-[10px] uppercase tracking-wider text-white">
                    <th className="border border-white/25 px-2.5 py-2.5 font-bold">Subject</th>
                    <th className="border border-white/25 px-1.5 py-2.5 text-center font-bold leading-tight">CA1<br /><span className="font-normal opacity-70">({card.assessment.ca1})</span></th>
                    <th className="border border-white/25 px-1.5 py-2.5 text-center font-bold leading-tight">CA2<br /><span className="font-normal opacity-70">({card.assessment.ca2})</span></th>
                    <th className="border border-white/25 px-1.5 py-2.5 text-center font-bold leading-tight">Exam<br /><span className="font-normal opacity-70">({card.assessment.exam})</span></th>
                    <th className="border border-white/25 px-1.5 py-2.5 text-center font-bold leading-tight">Total<br /><span className="font-normal opacity-70">(100)</span></th>
                    <th className="border border-white/25 px-1.5 py-2.5 text-center font-bold">Grade</th>
                    <th className="border border-white/25 px-1.5 py-2.5 text-center font-bold leading-tight">Class<br />Avg</th>
                    <th className="border border-white/25 px-3 py-2.5 font-bold">Remark</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {card.subjects.map((s, i) => (
                    <tr key={s.subject} className={i % 2 === 1 ? 'bg-[#f0f5fb]' : 'bg-white'}>
                      <td className="border border-line px-2.5 py-2 font-medium text-text">{s.subject}</td>
                      <td className="border border-line px-1.5 py-2 text-center text-muted">{s.ca1 ?? '–'}</td>
                      <td className="border border-line px-1.5 py-2 text-center text-muted">{s.ca2 ?? '–'}</td>
                      <td className="border border-line px-1.5 py-2 text-center text-muted">{s.exam ?? '–'}</td>
                      <td className="border border-line px-1.5 py-2 text-center font-bold text-text">{s.total ?? '–'}</td>
                      <td className={`border border-line px-1.5 py-2 text-center font-extrabold ${gradeTone(s.grade)}`}>{s.grade ?? '–'}</td>
                      <td className="border border-line px-1.5 py-2 text-center text-muted">{s.class_average ?? '–'}</td>
                      <td className="border border-line px-3 py-2 text-muted">{s.remark ?? '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* grading scale + performance summary — template's two panels */}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="overflow-hidden rounded-xl border border-line">
                <div className="bg-brand-ink px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-white">Grading Scale</div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 px-3 py-3">
                  {bands.map((b) => (
                    <div key={b.grade} className="flex items-baseline gap-1.5 text-[12px]">
                      <span className={`w-4 font-extrabold ${gradeTone(b.grade)}`}>{b.grade}</span>
                      <span className="font-semibold text-text">{b.min_mark}–{b.max_mark}</span>
                      <span className="text-muted">{b.remark}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-line">
                <div className="bg-brand-ink px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-white">Performance Summary</div>
                <div className="grid grid-cols-2 gap-2 p-2.5">
                  {[
                    ['Total Score', t.total !== null ? String(t.total) : '—'],
                    ['Average', t.average !== null ? `${t.average}%` : '—'],
                    ['Position', t.position ? `${ordinal(t.position)} of ${t.class_size}` : '—'],
                    ['Attendance', card.attendance.percent !== null && card.attendance.percent !== undefined ? `${card.attendance.percent}%` : '—'],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-lg border border-line bg-bg px-2 py-2 text-center">
                      <p className="text-[9px] font-bold uppercase tracking-wider text-muted">{k}</p>
                      <p className="mt-0.5 text-[15px] font-black text-brand-ink">{v}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* attendance detail line */}
            <p className="mt-2.5 text-[11px] text-muted">
              Attendance: <b className="text-text">{card.attendance.present} present</b> · {card.attendance.absent} absent · {card.attendance.late} late · {card.attendance.excused} excused — {card.attendance.days} school days recorded
            </p>

            {/* behavioural domains */}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Ratings title="Affective Domain" rows={card.affective} />
              <Ratings title="Psychomotor Skills" rows={card.psychomotor} />
            </div>

            {/* comments */}
            <div className="mt-5 space-y-4">
              <Comment label="Class Teacher’s Comment" text={card.comments.teacher} />
              <Comment label="Principal’s Comment" text={card.comments.principal} />
            </div>

            {/* signatures */}
            <div className="mt-8 grid grid-cols-3 gap-4 text-center text-[11px]">
              {[
                ['Class Teacher', (card as any).class_teacher || ''],
                ['Principal', ''],
                ['Parent / Guardian', card.student.guardian_name || ''],
              ].map(([label, sub]) => (
                <div key={label}>
                  <div className="mx-auto mb-1.5 h-px w-full max-w-[150px] bg-text/60" />
                  <p className="font-bold text-text">{label}</p>
                  {sub ? <p className="text-[10px] text-muted">{sub}</p> : null}
                </div>
              ))}
            </div>

            <footer className="mt-7 border-t border-line pt-3 text-center">
              <p className="text-[12px] font-bold text-brand-ink">
                {card.term.next_resumption ? `Next term begins ${fezDate(card.term.next_resumption)}` : 'Next term resumption date will be announced'}
              </p>
              <p className="mt-1 text-[10px] text-muted">
                Generated {new Date().toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' })} · {card.student.admission_no}
              </p>
            </footer>
          </div>

          <Chevrons flip />
        </article>

        <div className="no-print mt-4 flex justify-center sm:hidden">
          <button onClick={onDownload} disabled={pdfBusy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-3 text-sm font-bold text-white">
            {pdfBusy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Download Report Card PDF
          </button>
        </div>
      </div>
    </div>
  );
}

function InfoField({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? 'col-span-2' : ''}>
      <div className="rounded-md border border-line px-2.5 py-1.5">
        <p className="text-[9px] font-semibold uppercase tracking-wider text-muted">{label}</p>
        <p className="truncate text-[13px] font-bold leading-tight text-text" title={value}>{value || '—'}</p>
      </div>
    </div>
  );
}

function Ratings({ title, rows }: { title: string; rows: { item: string; rating: number }[] }) {
  if (!rows.length) return null;
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <div className="bg-brand-ink px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-white">{title}</div>
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.item} className="flex items-center justify-between px-3 py-1.5 text-xs">
            <span className="text-text">{r.item}</span>
            <span className="flex gap-1">
              {[1, 2, 3, 4, 5].map((i) => (
                <span key={i} className={`h-2 w-2 rounded-full ${i <= r.rating ? 'bg-brand' : 'border border-brand/40 bg-white'}`} />
              ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Comment({ label, text }: { label: string; text?: string | null }) {
  return (
    <div>
      <p className="text-[9px] font-semibold uppercase tracking-wider text-muted">{label}</p>
      <div className="mt-1 min-h-[38px] rounded-lg border border-line bg-bg px-3 py-2 text-sm italic text-text/90">
        {text || '—'}
      </div>
    </div>
  );
}

/** Full-screen report sheet for staff pages (teacher score entry, admin results). */
export function ReportOverlay({ card, onClose }: {
  card: CardData & { photo_data_url?: string | null };
  onClose: () => void;
}) {
  const [pdfBusy, setPdfBusy] = useState(false);
  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-bg">
      <ReportCardView
        card={card}
        onBack={onClose}
        backLabel="Close"
        pdfBusy={pdfBusy}
        onDownload={async () => {
          setPdfBusy(true);
          try { await buildReportCardPdf(card, { download: true }); } finally { setPdfBusy(false); }
        }}
      />
    </div>
  );
}
