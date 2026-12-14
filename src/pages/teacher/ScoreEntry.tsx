import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, termLabel, ApiError } from '../../lib/api';
import { PageHead, Card, Spinner, Alert } from '../admin/AdminLayout';
import { INPUT } from '../admin/Students';
import { Save, Send, Lock, CheckCircle2, History } from 'lucide-react';

interface Row {
  student_id: number; admission_no: string; full_name: string; has_photo: boolean;
  ca1: number | null; ca2: number | null; exam: number | null;
  total: number | null; grade: string | null; remark: string | null; submitted: boolean;
}

export default function ScoreEntry() {
  const [qs, setQs] = useSearchParams();
  const [lookup, setLookup] = useState<any>(null);
  const [pairs, setPairs] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);

  const classId = qs.get('class') || '';
  const armId = qs.get('arm') || '';
  const subjectId = qs.get('subject') || '';
  const termId = qs.get('term') || '';

  const [rows, setRows] = useState<Row[]>([]);
  const [assessment, setAssessment] = useState({ ca1: 10, ca2: 30, exam: 60 });
  const [locked, setLocked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [audit, setAudit] = useState<any[] | null>(null);
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    api('/structure/lookup').then((l) => setLookup(l));
  }, []);

  // teacher scope for the chosen term
  useEffect(() => {
    if (!termId) return;
    api(`/teacher/scope?term_id=${termId}`).then((r) => { setPairs(r.pairs); setAssignments(r.assignments || []); });
  }, [termId]);

  const load = () => {
    if (!classId || !armId || !subjectId || !termId) return;
    setLoading(true); setErr(''); setMsg('');
    api(`/teacher/score-sheet?class_id=${classId}&arm_id=${armId}&term_id=${termId}&subject_id=${subjectId}`)
      .then((r) => { setRows(r.rows); setAssessment(r.assessment); setLocked(r.locked); setDirty(false); })
      .catch((e) => setErr(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, [classId, armId, subjectId, termId]);

  const set = (sid: number, field: 'ca1' | 'ca2' | 'exam', value: string) => {
    const v = value === '' ? null : Math.min(Number(value), assessment[field]);
    setRows((rs) => rs.map((r) => {
      if (r.student_id !== sid) return r;
      const next = { ...r, [field]: v };
      const tot = (next.ca1 ?? 0) + (next.ca2 ?? 0) + (next.exam ?? 0);
      next.total = next.ca1 === null && next.ca2 === null && next.exam === null ? null : tot;
      next.grade = next.total === null ? null : next.total >= 80 ? 'A' : next.total >= 70 ? 'B' : next.total >= 60 ? 'C' : next.total >= 50 ? 'D' : next.total >= 40 ? 'E' : 'F';
      return next;
    }));
    setDirty(true);
  };

  const save = async (submit: boolean) => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      const entries = rows.map((r) => ({ student_id: r.student_id, ca1: r.ca1, ca2: r.ca2, exam: r.exam }));
      const r = await api('/teacher/scores', { body: { class_id: Number(classId), arm_id: Number(armId), term_id: Number(termId), subject_id: Number(subjectId), entries, submit } });
      setMsg(submit ? `Submitted — ${r.saved} scores sent for approval.` : `Draft saved — ${r.saved} scores.`);
      setDirty(false);
      load();
    } catch (e) {
      if (e instanceof ApiError && e.problems?.length) {
        const p = e.problems[0];
        const who = rows.find((x) => x.student_id === p.student_id)?.full_name || 'a student';
        setErr(`${e.message}: ${who} — ${p.error}`);
      } else setErr(e instanceof ApiError ? e.message : 'Could not save');
    } finally { setBusy(false); }
    }

  const term = lookup?.terms.find((t: any) => String(t.id) === termId);
  const session = lookup?.sessions.find((s: any) => s.id === term?.session_id);
  const cls = lookup?.classes.find((c: any) => String(c.id) === classId);
  const arm = lookup?.arms.find((a: any) => String(a.id) === armId);
  const subj = lookup?.subjects.find((s: any) => String(s.id) === subjectId);

  const myAssignments = useMemo(
    () => assignments.filter((a) => String(a.class_id) === classId && (a.arm_id === null || String(a.arm_id) === armId)),
    [assignments, classId, armId]
  );
  const pairOptions = useMemo(() => {
    const seen = new Set<string>(); const out: any[] = [];
    for (const p of pairs) { const k = `${p.class_id}:${p.arm_id}`; if (!seen.has(k)) { seen.add(k); out.push(p); } }
    return out;
  }, [pairs]);

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(qs);
    next.set(k, v);
    if (k === 'class' || k === 'arm') next.delete('subject');
    setQs(next, { replace: true });
  };

  if (!lookup) return <Spinner />;

  return (
    <>
      <PageHead title="Score Entry" sub={cls && subj ? `${subj.name} · ${cls.name} ${arm?.name ? 'Arm ' + arm.name : ''} · ${session?.name} ${term ? termLabel(term.number) : ''}` : 'Choose a class and subject'} />

      <div className="mb-4 flex flex-wrap gap-2">
        <select value={termId} onChange={(e) => setParam('term', e.target.value)} className={INPUT}>
          <option value="">Term…</option>
          {(lookup.terms || []).map((t: any) => {
            const ses = lookup.sessions.find((s: any) => s.id === t.session_id);
            return <option key={t.id} value={t.id}>{ses?.name} · {termLabel(t.number)}</option>;
          })}
        </select>
        <select value={classId} onChange={(e) => setParam('class', e.target.value)} className={INPUT}>
          <option value="">Class…</option>
          {pairOptions.map((p: any) => <option key={p.class_id} value={p.class_id}>{p.class_name}</option>).reduce((acc: any[], el: any, i, arr) => acc.some((x) => x.key === el.key) ? acc : [...acc, el], [])}
        </select>
        <select value={armId} onChange={(e) => setParam('arm', e.target.value)} className={INPUT} disabled={!classId}>
          <option value="">Arm…</option>
          {pairOptions.filter((p: any) => String(p.class_id) === classId).map((p: any) => <option key={p.arm_id} value={p.arm_id}>Arm {p.arm_name}</option>)}
        </select>
        <select value={subjectId} onChange={(e) => setParam('subject', e.target.value)} className={INPUT} disabled={!armId}>
          <option value="">Subject…</option>
          {myAssignments.map((a: any) => <option key={a.subject_id} value={a.subject_id}>{a.subject_name}</option>)}
        </select>
      </div>

      {err && <div className="mb-3"><Alert>{err}</Alert></div>}
      {msg && <div className="mb-4"><Alert kind="success">{msg}</Alert></div>}
      {locked && <div className="mb-3"><Alert kind="info"><span className="flex items-center gap-1.5"><Lock size={14} /> These results are approved/published and locked. Ask the principal to reopen them for a correction.</span></Alert></div>}

      {loading ? <Spinner label="Loading class list…" /> : rows.length === 0 ? (
        classId && armId && subjectId ? <Card className="p-6 text-center text-sm text-muted">No students in this class arm.</Card> : null
      ) : (
        <>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-line bg-bg text-left text-[11px] uppercase tracking-wider text-muted">
                    <th className="px-3 py-2.5 font-bold">Student</th>
                    <th className="w-24 px-2 py-2.5 text-center font-bold">CA1 <span className="font-normal">/{assessment.ca1}</span></th>
                    <th className="w-24 px-2 py-2.5 text-center font-bold">CA2 <span className="font-normal">/{assessment.ca2}</span></th>
                    <th className="w-24 px-2 py-2.5 text-center font-bold">Exam <span className="font-normal">/{assessment.exam}</span></th>
                    <th className="w-16 px-2 py-2.5 text-center font-bold">Total</th>
                    <th className="w-14 px-2 py-2.5 text-center font-bold">Grade</th>
                    <th className="px-3 py-2.5 font-bold">Remark</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {rows.map((r) => (
                    <tr key={r.student_id} className="border-b border-line/60 last:border-0">
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2.5">
                          {r.has_photo
                            ? <img src={`/api/admin/students/${r.student_id}/photo`} alt="" className="h-8 w-8 rounded-md border border-line object-cover" />
                            : <span className="flex h-8 w-8 items-center justify-center rounded-md bg-bg text-[10px] font-bold text-muted">{r.full_name.slice(0, 2).toUpperCase()}</span>}
                          <div>
                            <p className="font-semibold leading-tight text-text">{r.full_name}</p>
                            <p className="text-[11px] text-muted">{r.admission_no}</p>
                          </div>
                        </div>
                      </td>
                      {(['ca1', 'ca2', 'exam'] as const).map((f) => (
                        <td key={f} className="px-1.5 py-1.5">
                          <input
                            ref={(el) => { inputs.current[`${r.student_id}:${f}`] = el; }}
                            type="number" inputMode="decimal" min={0} max={assessment[f]} step={0.5}
                            disabled={locked}
                            value={r[f] ?? ''}
                            onChange={(e) => set(r.student_id, f, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                const order = ['ca1', 'ca2', 'exam'];
                                const nextField = order[order.indexOf(f) + 1];
                                if (nextField) inputs.current[`${r.student_id}:${nextField}`]?.focus();
                                else {
                                  const idx = rows.findIndex((x) => x.student_id === r.student_id);
                                  const below = rows[idx + 1];
                                  if (below) inputs.current[`${below.student_id}:ca1`]?.focus();
                                }
                              }
                            }}
                            className="w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-center text-sm outline-none focus:ring-2 focus:ring-brand/30 disabled:opacity-60"
                          />
                        </td>
                      ))}
                      <td className="px-2 py-2 text-center font-bold text-text">{r.total ?? '–'}</td>
                      <td className="px-2 py-2 text-center font-extrabold text-brand">{r.grade ?? '–'}</td>
                      <td className="px-3 py-2 text-xs text-muted">{r.remark ?? '–'}{r.submitted && <span className="ml-1.5 text-good">✓</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted">Enter scores and press Enter to jump to the next box. Nothing reaches the principal until you press Submit.</p>
            <div className="flex gap-2">
              <button disabled={busy || locked || !dirty} onClick={() => save(false)} className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2 text-sm font-semibold text-text hover:border-brand disabled:opacity-50"><Save size={15} /> Save draft</button>
              <button disabled={busy || locked} onClick={() => { if (dirty && !confirm('You have unsaved changes — submit without saving? Press Cancel to go back and save first.')) return; save(true); }} className="flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-deep disabled:opacity-50"><Send size={15} /> {busy ? 'Working…' : 'Submit for approval'}</button>
            </div>
          </div>

          {audit && (
            <Card className="mt-4 p-4">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-text"><History size={15} /> Change history</h3>
              <ul className="mt-2 space-y-1 text-xs text-muted">
                {audit.map((a) => <li key={a.id}>{new Date(a.at).toLocaleString()} — {a.actor_name || 'system'} {a.action}d {a.student_name}</li>)}
              </ul>
            </Card>
          )}
          <button onClick={() => api(`/teacher/score-audit?term_id=${termId}`).then((r) => setAudit(r.rows))} className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"><History size={13} /> View change history</button>
        </>
      )}
    </>
  );
}
