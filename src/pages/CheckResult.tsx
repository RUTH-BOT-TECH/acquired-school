import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, termLabel } from '../lib/api';
import { buildReportCardPdf, type CardData } from '../lib/card';
import {
  ArrowLeft, FileText, Download, Printer, AlertCircle, Loader2, Lock, Eye, EyeOff,
} from 'lucide-react';

interface TermRow { id: number; number: number; session_id: number; opens_on?: string; closes_on?: string; is_current?: boolean; }
interface SessionRow { id: number; name: string; }
interface Lookup { sessions: SessionRow[]; terms: TermRow[]; }

function ordinal(n: number) {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  switch (n % 10) { case 1: return `${n}st`; case 2: return `${n}nd`; case 3: return `${n}rd`; default: return `${n}th`; }
}

export default function CheckResult() {
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [admission, setAdmission] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [sessionId, setSessionId] = useState('');
  const [termId, setTermId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [card, setCard] = useState<(CardData & { photo_data_url?: string | null }) | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [lookupErr, setLookupErr] = useState(false);

  // Load the session / term list when the page opens, so the dropdowns are
  // already filled before anyone taps them (tapping used to open an empty
  // native select while the fetch was still in flight).
  const ensureLookup = async () => {
    if (lookup) return;
    try {
      const r = await api<Lookup & { ok: boolean }>('/public/structure/lookup-pub');
      setLookup({ sessions: r.sessions, terms: r.terms });
      setLookupErr(false);
      const cur = r.terms.find((t) => (t as any).is_current);
      const sess = cur ? cur.session_id : r.sessions[0]?.id;
      if (sess) {
        setSessionId(String(sess));
        const t = r.terms.find((x) => x.session_id === sess && x.is_current) || r.terms.find((x) => x.session_id === sess);
        if (t) setTermId(String(t.id));
      }
    } catch {
      setLookupErr(true);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { ensureLookup(); }, []);

  const termsForSession = lookup ? lookup.terms.filter((t) => t.session_id === Number(sessionId)) : [];

  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!admission.trim() || !pin.trim() || !termId) { setError('Enter your admission number, result PIN and term'); return; }
    setBusy(true);
    try {
      const r = await api<{ card: CardData }>('/public/check', {
        body: { admission_no: admission.trim(), pin: pin.trim(), term_id: Number(termId) },
      });
      setCard(r.card);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not check the result. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    if (!card) return;
    setPdfBusy(true);
    try {
      await buildReportCardPdf(card as CardData, { logoUrl: '/img/logo.png', download: true });
    } finally {
      setPdfBusy(false);
    }
  };

  if (card) {
    return <ReportCardView card={card} onBack={() => setCard(null)} onDownload={download} pdfBusy={pdfBusy} />;
  }

  return (
    <div className="min-h-screen bg-bg">
      <div className="bg-brand-deep">
        <div className="mx-auto flex max-w-6xl items-center px-4 py-2.5 sm:px-6">
          <Link to="/" className="flex items-center gap-1.5 text-xs font-semibold text-white/90 hover:text-white">
            <ArrowLeft size={14} /> Back to homepage
          </Link>
        </div>
      </div>

      <div className="mx-auto max-w-lg px-4 py-10">
        <div className="flex flex-col items-center text-center">
          <img src="/img/logo.png" alt="" className="h-20 w-20 rounded-full ring-1 ring-line" />
          <h1 className="mt-4 text-xl font-extrabold text-brand-ink">Check Result</h1>
          <p className="mt-1 text-sm text-muted">Students and parents — view and download your report card</p>
        </div>

        <form onSubmit={check} className="mt-7 rounded-2xl border border-line bg-surface p-6 shadow-sm">
          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm text-bad">
              <AlertCircle size={16} className="mt-0.5 shrink-0" /> {error}
            </div>
          )}

          <label className="block text-xs font-bold uppercase tracking-wider text-muted">Admission Number</label>
          <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-line px-3 focus-within:ring-2 focus-within:ring-brand/30">
            <span className="text-xs font-bold text-muted">#</span>
            <input
              value={admission}
              onChange={(e) => setAdmission(e.target.value.toUpperCase())}
              placeholder="ACQ-2026-0001"
              className="w-full bg-transparent py-2.5 text-sm uppercase tracking-wide text-text outline-none placeholder:text-muted/50"
            />
          </div>

          <label className="mt-4 block text-xs font-bold uppercase tracking-wider text-muted">Result PIN</label>
          <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-line px-3 focus-within:ring-2 focus-within:ring-brand/30">
            <Lock size={15} className="text-muted" />
            <input
              type={showPin ? 'text' : 'password'}
              value={pin}
              onChange={(e) => setPin(e.target.value.toUpperCase())}
              placeholder="XXXX-XXXX-XXXX"
              className="w-full bg-transparent py-2.5 text-sm uppercase tracking-widest text-text outline-none placeholder:text-muted/50"
            />
            <button type="button" onClick={() => setShowPin((s) => !s)} className="text-muted hover:text-text" aria-label="Show PIN">
              {showPin ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-muted">Academic Session</label>
              <select
                value={sessionId}
                disabled={!lookup}
                onChange={(e) => {
                  setSessionId(e.target.value);
                  setTermId('');
                }}
                className="mt-1.5 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-text outline-none focus:ring-2 focus:ring-brand/30 disabled:opacity-60"
              >
                <option value="">{lookup ? 'Select…' : 'Loading…'}</option>
                {(lookup?.sessions || []).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-muted">Term</label>
              <select
                value={termId}
                disabled={!lookup || !sessionId}
                onChange={(e) => setTermId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-text outline-none focus:ring-2 focus:ring-brand/30 disabled:opacity-60"
              >
                <option value="">{lookup ? 'Select…' : 'Loading…'}</option>
                {termsForSession.map((t) => (
                  <option key={t.id} value={t.id}>{t.number}</option>
                ))}
              </select>
            </div>
          </div>
          {lookupErr && (
            <p className="mt-2 text-xs text-bad">
              Could not load the session and term list.{' '}
              <button type="button" onClick={() => { setLookupErr(false); ensureLookup(); }} className="font-semibold underline">Try again</button>
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-bold text-white transition hover:bg-brand-deep disabled:opacity-60"
          >
            {busy ? <Loader2 size={17} className="animate-spin" /> : <FileText size={17} />}
            {busy ? 'Checking…' : 'Check Result'}
          </button>

          <p className="mt-4 text-center text-xs leading-relaxed text-muted">
            Your result PIN is issued by the school office. Only published, approved results can be viewed here.
          </p>
        </form>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------- report card */

type Band = { min_mark: number; max_mark: number; grade: string; remark: string };
const FALLBACK_BANDS: Band[] = [
  { min_mark: 80, max_mark: 100, grade: 'A', remark: 'Excellent' },
  { min_mark: 70, max_mark: 79, grade: 'B', remark: 'Very Good' },
  { min_mark: 60, max_mark: 69, grade: 'C', remark: 'Good' },
  { min_mark: 50, max_mark: 59, grade: 'D', remark: 'Pass' },
  { min_mark: 40, max_mark: 49, grade: 'E', remark: 'Fair' },
  { min_mark: 0, max_mark: 39, grade: 'F', remark: 'Fail' },
];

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

function ReportCardView({
  card, onBack, onDownload, pdfBusy,
}: {
  card: CardData & { photo_data_url?: string | null };
  onBack: () => void;
  onDownload: () => void;
  pdfBusy: boolean;
}) {
  const t = card.totals;
  const bands = (card.bands && card.bands.length ? card.bands : FALLBACK_BANDS)
    .slice().sort((a, b) => b.min_mark - a.min_mark);
  const half = Math.ceil(bands.length / 2);
  const termWord = termLabel(card.term.number).toUpperCase();

  return (
    <div className="min-h-screen bg-bg">
      <div className="no-print sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <button onClick={onBack} className="flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">
            <ArrowLeft size={15} /> Check another
          </button>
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
        <article className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm print:rounded-none print:border-0 print:shadow-none">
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
            {/* info grid — like the template: labelled field boxes */}
            <div className="flex flex-col gap-4 sm:flex-row">
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-5 gap-y-3">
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

            {/* score table */}
            <div className="mt-6 overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-[13px]">
                <thead>
                  <tr className="bg-brand-ink text-left text-[10px] uppercase tracking-wider text-white">
                    <th className="border-r border-white/20 px-2.5 py-2.5 font-bold">Subject</th>
                    <th className="border-r border-white/20 px-1.5 py-2.5 text-center font-bold leading-tight">CA1<br /><span className="font-normal opacity-70">({card.assessment.ca1})</span></th>
                    <th className="border-r border-white/20 px-1.5 py-2.5 text-center font-bold leading-tight">CA2<br /><span className="font-normal opacity-70">({card.assessment.ca2})</span></th>
                    <th className="border-r border-white/20 px-1.5 py-2.5 text-center font-bold leading-tight">Exam<br /><span className="font-normal opacity-70">({card.assessment.exam})</span></th>
                    <th className="border-r border-white/20 px-1.5 py-2.5 text-center font-bold leading-tight">Total<br /><span className="font-normal opacity-70">(100)</span></th>
                    <th className="border-r border-white/20 px-1.5 py-2.5 text-center font-bold">Grade</th>
                    <th className="border-r border-white/20 px-1.5 py-2.5 text-center font-bold leading-tight">Class<br />Avg</th>
                    <th className="px-3 py-2.5 font-bold">Remark</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {card.subjects.map((s, i) => (
                    <tr key={s.subject} className={`border-b border-line/70 ${i % 2 === 1 ? 'bg-[#f0f5fb]' : 'bg-white'}`}>
                      <td className="border-r border-line/70 px-2.5 py-2 font-medium text-text">{s.subject}</td>
                      <td className="border-r border-line/70 px-1.5 py-2 text-center text-muted">{s.ca1 ?? '–'}</td>
                      <td className="border-r border-line/70 px-1.5 py-2 text-center text-muted">{s.ca2 ?? '–'}</td>
                      <td className="border-r border-line/70 px-1.5 py-2 text-center text-muted">{s.exam ?? '–'}</td>
                      <td className="border-r border-line/70 px-1.5 py-2 text-center font-bold text-text">{s.total ?? '–'}</td>
                      <td className={`border-r border-line/70 px-1.5 py-2 text-center font-extrabold ${gradeTone(s.grade)}`}>{s.grade ?? '–'}</td>
                      <td className="border-r border-line/70 px-1.5 py-2 text-center text-muted">{s.class_average ?? '–'}</td>
                      <td className="px-3 py-2 text-muted">{s.remark ?? '–'}</td>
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
                    <div key={k} className="rounded-lg bg-bg px-2 py-2 text-center">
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
      <p className="text-[9px] font-semibold uppercase tracking-wider text-muted">{label}</p>
      <p className="truncate border-b border-line pb-1 pt-0.5 text-[13px] font-bold text-text" title={value}>{value || '—'}</p>
    </div>
  );
}

function Ratings({ title, rows }: { title: string; rows: { item: string; rating: number }[] }) {
  if (!rows.length) return null;
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <div className="bg-brand-ink px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-white">{title}</div>
      <ul className="divide-y divide-line/70">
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
      <div className="mt-1 min-h-[38px] rounded-lg bg-bg px-3 py-2 text-sm italic text-text/90">
        {text || '—'}
      </div>
    </div>
  );
}
