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
      const r = await api<Lookup & { ok: boolean }>('/structure/lookup-pub');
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
                  const opts = lookup ? lookup.terms.filter((x) => x.session_id === Number(e.target.value)) : [];
                  const t = opts.find((x) => x.is_current) || opts[0];
                  setTermId(t ? String(t.id) : '');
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
                  <option key={t.id} value={t.id}>{termLabel(t.number)}{t.is_current ? ' (current)' : ''}</option>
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

function ReportCardView({
  card, onBack, onDownload, pdfBusy,
}: {
  card: CardData & { photo_data_url?: string | null };
  onBack: () => void;
  onDownload: () => void;
  pdfBusy: boolean;
}) {
  const t = card.totals;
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
          {/* header */}
          <header className="flex items-center gap-4 bg-brand-ink px-5 py-4 text-white sm:px-7">
            <img src="/img/logo.png" alt="" className="h-14 w-14 shrink-0 rounded-full sm:h-16 sm:w-16" />
            <div className="text-center leading-tight flex-1">
              <p className="text-sm font-extrabold tracking-wide sm:text-lg">{(card.school.name || 'ACQUIRED EDUCATIONAL CONSULT').toUpperCase()}</p>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/80 sm:text-xs">{card.school.motto || 'BUILDING NEW GENERATION'}</p>
              <div className="mx-auto mt-1.5 h-0.5 w-24 rounded-full bg-white/30" />
              <p className="mt-1.5 text-[10px] text-white/70">{(card.school.address || 'Lagos, Nigeria')} · TERMLY REPORT CARD</p>
            </div>
          </header>

          <div className="p-5 sm:p-7">
            {/* biodata */}
            <div className="flex gap-4">
              {card.photo_data_url ? (
                <img src={card.photo_data_url} alt="" className="h-28 w-24 rounded-lg border border-line object-cover" />
              ) : (
                <div className="flex h-28 w-24 items-center justify-center rounded-lg border border-dashed border-line text-[10px] text-muted">NO PHOTO</div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Student</p>
                <h2 className="text-lg font-extrabold text-text sm:text-xl">{card.student.full_name}</h2>
                <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted sm:text-[13px]">
                  <span><b className="text-text">Admission No:</b> {card.student.admission_no}</span>
                  <span><b className="text-text">Class:</b> {card.student.class_name} {card.student.arm}</span>
                  <span><b className="text-text">Gender:</b> {card.student.gender ? card.student.gender[0].toUpperCase() + card.student.gender.slice(1) : '—'}</span>
                  <span><b className="text-text">Date of Birth:</b> {card.student.dob ? String(card.student.dob).slice(0, 10) : '—'}</span>
                </div>
                <div className="mt-2 flex gap-4 text-xs font-bold text-brand-ink">
                  <span>{card.term.session}</span>
                  <span>·</span>
                  <span>{termLabel(card.term.number).toUpperCase()}</span>
                </div>
              </div>
              <div className="hidden shrink-0 text-right sm:block">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Position</p>
                <p className="text-2xl font-extrabold text-brand">{t.position ? ordinal(t.position) : '—'}</p>
                <p className="text-[11px] text-muted">of {t.class_size} students</p>
                {t.tied && <p className="text-[10px] text-warn">Tied average</p>}
              </div>
            </div>

            {/* scores */}
            <div className="mt-6 overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-sm">
                <thead>
                  <tr className="bg-brand-ink text-left text-[11px] uppercase tracking-wider text-white">
                    <th className="rounded-l-lg px-3 py-2.5 font-bold">Subject</th>
                    <th className="px-2 py-2.5 text-center font-bold">CA1 <span className="font-normal opacity-70">({card.assessment.ca1})</span></th>
                    <th className="px-2 py-2.5 text-center font-bold">CA2 <span className="font-normal opacity-70">({card.assessment.ca2})</span></th>
                    <th className="px-2 py-2.5 text-center font-bold">Exam <span className="font-normal opacity-70">({card.assessment.exam})</span></th>
                    <th className="px-2 py-2.5 text-center font-bold">Total</th>
                    <th className="px-2 py-2.5 text-center font-bold">Grade</th>
                    <th className="rounded-r-lg px-3 py-2.5 font-bold">Remark</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {card.subjects.map((s) => (
                    <tr key={s.subject} className="border-b border-line/70 last:border-0">
                      <td className="px-3 py-2 font-medium text-text">{s.subject}</td>
                      <td className="px-2 py-2 text-center text-muted">{s.ca1 ?? '–'}</td>
                      <td className="px-2 py-2 text-center text-muted">{s.ca2 ?? '–'}</td>
                      <td className="px-2 py-2 text-center text-muted">{s.exam ?? '–'}</td>
                      <td className="px-2 py-2 text-center font-bold text-text">{s.total ?? '–'}</td>
                      <td className="px-2 py-2 text-center font-extrabold text-brand">{s.grade ?? '–'}</td>
                      <td className="px-3 py-2 text-muted">{s.remark ?? '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* summary */}
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { k: 'Total Score', v: t.total !== null ? String(t.total) : '—' },
                { k: 'Average', v: t.average !== null ? `${t.average}%` : '—' },
                { k: 'Position', v: t.position ? `${ordinal(t.position)} of ${t.class_size}` : '—' },
                { k: 'Attendance', v: `${card.attendance.present + card.attendance.late}/${card.attendance.days} days` },
              ].map((x) => (
                <div key={x.k} className="rounded-xl bg-bg px-3 py-2.5 text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted">{x.k}</p>
                  <p className="mt-0.5 text-base font-extrabold text-text">{x.v}</p>
                </div>
              ))}
            </div>

            {/* affective + psychomotor */}
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <Ratings title="Affective Domain" rows={card.affective} />
              <Ratings title="Psychomotor Skills" rows={card.psychomotor} />
            </div>

            {/* comments */}
            <div className="mt-6 space-y-4">
              <Comment label="Class Teacher’s Comment" text={card.comments.teacher} />
              <Comment label="Principal’s Comment" text={card.comments.principal} />
            </div>

            {/* signatures */}
            <div className="no-print mt-8 grid grid-cols-3 gap-4 text-center text-[11px] text-muted">
              {['Class Teacher', 'Principal', 'Parent / Guardian'].map((s) => (
                <div key={s}>
                  <div className="mx-auto mb-1.5 h-px w-full max-w-[140px] bg-text/50" />
                  {s}
                </div>
              ))}
            </div>

            <footer className="mt-6 border-t border-line pt-3 text-center text-[11px] text-muted">
              {card.term.next_resumption ? `Next term begins ${String(card.term.next_resumption).slice(0, 10)}` : 'Next term resumption date will be announced'}
            </footer>
          </div>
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

function Ratings({ title, rows }: { title: string; rows: { item: string; rating: number }[] }) {
  if (!rows.length) return null;
  return (
    <div className="rounded-xl border border-line">
      <div className="rounded-t-xl bg-brand px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-white">{title}</div>
      <ul className="divide-y divide-line/70">
        {rows.map((r) => (
          <li key={r.item} className="flex items-center justify-between px-3 py-1.5 text-xs">
            <span className="text-text">{r.item}</span>
            <span className="flex gap-1">
              {[1, 2, 3, 4, 5].map((i) => (
                <span key={i} className={`h-2 w-2 rounded-full ${i <= r.rating ? 'bg-brand' : 'bg-line'}`} />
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
      <p className="text-[10px] font-bold uppercase tracking-wider text-muted">{label}</p>
      <div className="mt-1 min-h-[34px] rounded-lg border border-line px-3 py-2 text-sm italic text-text/90">
        {text || '—'}
      </div>
    </div>
  );
}
