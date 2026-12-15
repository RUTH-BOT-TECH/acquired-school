import { useEffect, useState } from 'react';
import { api, termLabel, ApiError } from '../../lib/api';
import { buildReportCardPdf, type CardData } from '../../lib/card';
import { ReportCardView } from '../../components/ReportCardView';
import { useAuth } from '../../App';
import { Loader2, FileText } from 'lucide-react';

/* Student portal — after signing in, a student lands straight on their own
   report card. Nothing else about the school is visible here. */

interface TermRow { id: number; number: number; session_id: number; is_current?: boolean; }
interface SessionRow { id: number; name: string; }

export default function StudentArea() {
  const { me, logout } = useAuth();
  const [terms, setTerms] = useState<TermRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [termId, setTermId] = useState('');
  const [card, setCard] = useState<(CardData & { photo_data_url?: string | null }) | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [pdfBusy, setPdfBusy] = useState(false);

  useEffect(() => {
    api<{ sessions: SessionRow[]; terms: TermRow[] }>('/public/structure/lookup-pub')
      .then((r) => {
        setSessions(r.sessions || []);
        setTerms(r.terms || []);
        const cur = (r.terms || []).find((t) => t.is_current) || (r.terms || [])[0];
        if (cur) setTermId(String(cur.id));
      })
      .catch(() => setErr('Could not load the school terms'));
  }, []);

  useEffect(() => {
    if (!termId) return;
    setLoading(true); setErr('');
    api<{ card: CardData }>(`/student/report-card?term_id=${termId}`)
      .then((r) => {
        setCard({ ...r.card, photo_data_url: r.card.student.has_photo ? '/api/student/photo' : null });
      })
      .catch((e) => setErr(e instanceof ApiError ? e.message : 'Could not load the report card'))
      .finally(() => setLoading(false));
  }, [termId]);

  const term = terms.find((t) => String(t.id) === termId);
  const session = sessions.find((s) => s.id === term?.session_id);

  return (
    <div className="min-h-screen bg-bg">
      {card ? (
        <ReportCardView
          card={card}
          onBack={logout}
          backLabel="Sign out"
          pdfBusy={pdfBusy}
          onDownload={async () => {
            setPdfBusy(true);
            try { await buildReportCardPdf(card, { download: true }); } finally { setPdfBusy(false); }
          }}
          extra={
            <select
              value={termId}
              onChange={(e) => setTermId(e.target.value)}
              className="rounded-lg border border-line bg-surface px-2.5 py-2 text-sm font-semibold text-text"
              title="Choose term"
            >
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {sessions.find((s) => s.id === t.session_id)?.name} · {termLabel(t.number)}
                </option>
              ))}
            </select>
          }
        />
      ) : (
        <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
          <img src="/img/logo.png" alt="" className="h-16 w-16 rounded-full" />
          <p className="text-lg font-black text-brand-ink">
            {me ? `Welcome, ${me.full_name.split(' ')[0]}` : 'Student portal'}
          </p>
          {loading && (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Loader2 size={16} className="animate-spin" /> Loading your report card…
            </p>
          )}
          {err && <p className="text-sm text-bad">{err}</p>}
          {!loading && !err && termId && (
            <p className="flex items-center gap-2 text-sm text-muted">
              <FileText size={16} /> No report card yet for this term.
            </p>
          )}
          <button onClick={logout} className="text-sm font-semibold text-brand hover:underline">Sign out</button>
        </div>
      )}
    </div>
  );
}
