import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { buildReportCardPdf, type CardData } from '../lib/card';
import { ReportCardView } from '../components/ReportCardView';
import {
  ArrowLeft, FileText, AlertCircle, Loader2, Lock, Eye, EyeOff,
} from 'lucide-react';

interface TermRow { id: number; number: number; session_id: number; opens_on?: string; closes_on?: string; is_current?: boolean; }
interface SessionRow { id: number; name: string; }
interface Lookup { sessions: SessionRow[]; terms: TermRow[]; }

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
