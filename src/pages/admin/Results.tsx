import { useEffect, useMemo, useState } from 'react';
import { api, fmtDate, termLabel, ApiError } from '../../lib/api';
import { useAuth } from '../../App';
import { PageHead, Card, Spinner, Alert, Empty } from './AdminLayout';
import { Modal, Field, INPUT } from './Students';
import { CheckCircle2, Undo2, Send, Lock, Unlock, Eye } from 'lucide-react';
import { buildReportCardPdf, type CardData } from '../../lib/card';

interface ArmRow { class_id: number; class_name: string; arm_id: number; arm_name: string; students: number; submitted: number; returned: number; approved: number; published: number }

export default function ResultsControl() {
  const { me } = useAuth();
  const [lookup, setLookup] = useState<any>(null);
  const [termId, setTermId] = useState('');
  const [arms, setArms] = useState<ArmRow[]>([]);
  const [selected, setSelected] = useState<ArmRow | null>(null);
  const [students, setStudents] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [viewCard, setViewCard] = useState<CardData | null>(null);
  const [reopenFor, setReopenFor] = useState<ArmRow | null>(null);

  useEffect(() => {
    api('/structure/lookup').then((l) => {
      setLookup(l);
      const cur = l.terms.find((t: any) => t.is_current);
      if (cur) setTermId(String(cur.id));
    });
  }, []);

  const loadArms = () => {
    if (!termId) return;
    api(`/results/classes/status?term_id=${termId}`).then((r) => setArms(r.rows)).catch((e) => setErr(e.message));
  };
  useEffect(loadArms, [termId]);

  const loadStudents = (a: ArmRow) => {
    setSelected(a); setErr(''); setMsg('');
    api(`/results/term-status?class_id=${a.class_id}&arm_id=${a.arm_id}&term_id=${termId}`).then((r) => setStudents(r.students));
  };

  const term = lookup?.terms.find((t: any) => String(t.id) === termId);
  const session = lookup?.sessions.find((s: any) => s.id === term?.session_id);

  const act = async (path: string, body: object, ok: string) => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      await api(path, { body });
      setMsg(ok);
      loadArms();
      if (selected) loadStudents(selected);
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Failed'); } finally { setBusy(false); }
  };

  const openCard = async (studentId: number) => {
    try {
      const r = await api(`/results/report-card/${studentId}?term_id=${termId}`);
      const photo = students.find((s) => s.student_id === studentId)?.has_photo
        ? `/api/admin/students/${studentId}/photo` : null;
      setViewCard({ ...r.card, photo_data_url: photo });
    } catch (e: any) { setErr(e.message); }
  };

  const statusBadge = (s: string | null) => {
    const map: Record<string, string> = {
      draft: 'bg-bg text-muted', submitted: 'bg-warn/10 text-warn', returned: 'bg-bad/10 text-bad',
      approved: 'bg-brand/10 text-brand-ink', published: 'bg-good/10 text-good',
    };
    return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${map[s || 'draft'] || 'bg-bg text-muted'}`}>{s || 'draft'}</span>;
  };

  return (
    <>
      <PageHead title="Results & Approval" sub="Submit → Review → Approve → Publish" right={
        <select value={termId} onChange={(e) => { setTermId(e.target.value); setSelected(null); }} className={`${INPUT} w-auto`}>
          {(lookup?.terms || []).filter((t: any) => lookup.sessions.find((s: any) => s.id === t.session_id && !s.archived)).map((t: any) => {
            const ses = lookup.sessions.find((s: any) => s.id === t.session_id);
            return <option key={t.id} value={t.id}>{ses?.name} · {termLabel(t.number)}</option>;
          })}
        </select>
      } />
      {msg && <div className="mb-3"><Alert kind="success">{msg}</Alert></div>}
      {err && <div className="mb-3"><Alert>{err}</Alert></div>}

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
                <th className="px-4 py-2.5 font-bold">Class</th>
                <th className="px-3 py-2.5 text-center font-bold">Students</th>
                <th className="px-3 py-2.5 text-center font-bold">Submitted</th>
                <th className="px-3 py-2.5 text-center font-bold">Returned</th>
                <th className="px-3 py-2.5 text-center font-bold">Approved</th>
                <th className="px-3 py-2.5 text-center font-bold">Published</th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {arms.map((a) => (
                <tr key={`${a.class_id}:${a.arm_id}`} className={`border-b border-line/60 last:border-0 ${selected?.class_id === a.class_id && selected?.arm_id === a.arm_id ? 'bg-brand/5' : ''}`}>
                  <td className="px-4 py-2.5 font-semibold text-text">{a.class_name} {a.arm_name}</td>
                  <td className="px-3 py-2.5 text-center tabular text-muted">{a.students}</td>
                  <td className="px-3 py-2.5 text-center tabular text-warn">{a.submitted || '—'}</td>
                  <td className="px-3 py-2.5 text-center tabular text-bad">{a.returned || '—'}</td>
                  <td className="px-3 py-2.5 text-center tabular text-brand">{a.approved || '—'}</td>
                  <td className="px-3 py-2.5 text-center tabular text-good">{a.published || '—'}</td>
                  <td className="px-3 py-2.5 text-right">
                    <button onClick={() => loadStudents(a)} className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-brand hover:border-brand">Open</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {selected && (
        <Card className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
            <div>
              <h2 className="text-sm font-bold text-text">{selected.class_name} {selected.arm_name} — {session?.name} {term ? termLabel(term.number) : ''}</h2>
              <p className="text-xs text-muted">The workflow: form teacher submits → principal approves or returns → administrator publishes.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {selected.approved + selected.published + selected.submitted + selected.returned === 0 && (
                <button disabled={busy} onClick={() => act('/results/submit', { class_id: selected.class_id, arm_id: selected.arm_id, term_id: Number(termId) }, 'Class submitted for approval')} className="flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"><Send size={13} /> Submit for approval</button>
              )}
              {selected.submitted > 0 && me?.role !== 'teacher' && (
                <>
                  <button disabled={busy} onClick={() => act('/results/approve', { class_id: selected.class_id, arm_id: selected.arm_id, term_id: Number(termId) }, 'Results approved')} className="flex items-center gap-1.5 rounded-lg bg-good px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"><CheckCircle2 size={13} /> Approve</button>
                  <button disabled={busy} onClick={() => { const reason = prompt('Why are these results being returned for correction?') || ''; if (reason) act('/results/return', { class_id: selected.class_id, arm_id: selected.arm_id, term_id: Number(termId), reason }, 'Returned to the teacher'); }} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-bad disabled:opacity-60"><Undo2 size={13} /> Return</button>
                </>
              )}
              {selected.approved > 0 && me?.role === 'super_admin' && (
                <button disabled={busy} onClick={() => act('/results/publish', { class_id: selected.class_id, arm_id: selected.arm_id, term_id: Number(termId) }, 'Results published — parents can now check them')} className="flex items-center gap-1.5 rounded-lg bg-brand-ink px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"><Unlock size={13} /> Publish results</button>
              )}
              {selected.published > 0 && me?.role === 'super_admin' && (
                <button disabled={busy} onClick={() => setReopenFor(selected)} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-text disabled:opacity-60"><Lock size={13} /> Reopen for correction</button>
              )}
            </div>
          </div>

          {students.length === 0 ? <Empty>No active students in this arm.</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
                    <th className="px-4 py-2.5 font-bold">Student</th>
                    <th className="px-3 py-2.5 text-center font-bold">Scores entered</th>
                    <th className="px-3 py-2.5 font-bold">Result status</th>
                    <th className="px-3 py-2.5 font-bold">Teacher comment</th>
                    <th className="px-3 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {students.map((s) => (
                    <tr key={s.student_id} className="border-b border-line/60 last:border-0">
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-text">{s.full_name}</p>
                        <p className="text-[11px] text-muted tabular">{s.admission_no}</p>
                      </td>
                      <td className="px-3 py-2.5 text-center tabular text-muted">{s.scores_submitted}/{s.scores_entered} submitted</td>
                      <td className="px-3 py-2.5">{statusBadge(s.status)}{s.return_reason && <p className="mt-1 text-[11px] text-bad">{s.return_reason}</p>}</td>
                      <td className="max-w-[220px] truncate px-3 py-2.5 text-xs text-muted">{s.teacher_comment || '—'}</td>
                      <td className="px-3 py-2.5 text-right">
                        <button onClick={() => openCard(s.student_id)} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-brand hover:border-brand"><Eye size={13} /> Report card</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {viewCard && (
        <Modal title={`Report card — ${viewCard.student.full_name}`} onClose={() => setViewCard(null)}>
          <ReportPreview card={viewCard} onClose={() => setViewCard(null)} />
        </Modal>
      )}
      {reopenFor && (
        <Modal title="Reopen published results" onClose={() => setReopenFor(null)}>
          <ReopenForm onClose={() => setReopenFor(null)} onSubmit={async (reason) => {
            await act('/results/reopen', { class_id: reopenFor.class_id, arm_id: reopenFor.arm_id, term_id: Number(termId), reason }, 'Reopened — the change is in the audit log');
            setReopenFor(null);
          }} />
        </Modal>
      )}
    </>
  );
}

function ReportPreview({ card, onClose }: { card: CardData; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <div className="rounded-xl bg-bg p-4 text-sm">
        <p className="font-bold text-text">{card.student.full_name}</p>
        <p className="text-xs text-muted">{card.student.admission_no} · {card.student.class_name} {card.student.arm} · {card.term.session} · {termLabel(card.term.number)}</p>
        <p className="mt-2 text-xs text-muted">Status: <b className="uppercase">{card.status}</b></p>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-lg bg-surface p-2"><p className="text-muted">Average</p><p className="font-bold">{card.totals.average ?? '—'}%</p></div>
          <div className="rounded-lg bg-surface p-2"><p className="text-muted">Position</p><p className="font-bold">{card.totals.position ?? '—'} / {card.totals.class_size}</p></div>
          <div className="rounded-lg bg-surface p-2"><p className="text-muted">Total</p><p className="font-bold">{card.totals.total ?? '—'}</p></div>
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Close</button>
        <button disabled={busy} onClick={async () => { setBusy(true); try { await buildReportCardPdf(card, { download: true }); } finally { setBusy(false); } }} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy ? 'Building…' : 'Download PDF'}</button>
      </div>
    </div>
  );
}

function ReopenForm({ onClose, onSubmit }: { onClose: () => void; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState('');
  return (
    <div className="space-y-3">
      <Alert kind="info">Reopening unlocks the scores so a correction can be made. The reason is recorded in the audit log with your name.</Alert>
      <Field label="Reason for reopening *">
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={INPUT} placeholder="e.g. Physics exam score for one student was mis-entered" />
      </Field>
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
        <button disabled={reason.trim().length < 5} onClick={() => onSubmit(reason.trim())} className="rounded-lg bg-bad px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Reopen results</button>
      </div>
    </div>
  );
}
