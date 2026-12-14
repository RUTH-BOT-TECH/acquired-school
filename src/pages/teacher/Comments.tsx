import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, termLabel } from '../../lib/api';
import { PageHead, Card, Spinner, Alert } from '../admin/AdminLayout';
import { INPUT } from '../admin/Students';
import { Save } from 'lucide-react';

/**
 * Form-teacher comments. Only the form teacher of the class/arm can save
 * (the server enforces it: POST /teacher/comments → 403 for everyone else).
 * Locked once the principal has approved or the results are published.
 */
interface Stu { id: number; admission_no: string; full_name: string; teacher_comment: string | null; principal_comment: string | null; status: string | null }

export default function Comments() {
  const [qs, setQs] = useSearchParams();
  const [lookup, setLookup] = useState<any>(null);
  const [pairs, setPairs] = useState<any[]>([]);
  const [students, setStudents] = useState<Stu[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const classId = qs.get('class') || '';
  const armId = qs.get('arm') || '';
  const termId = qs.get('term') || '';

  useEffect(() => { api('/structure/lookup').then(setLookup); }, []);
  useEffect(() => {
    if (!termId) return;
    api(`/teacher/scope?term_id=${termId}`).then((r) => setPairs(r.pairs));
  }, [termId]);

  const load = () => {
    if (!classId || !armId || !termId) return;
    setLoading(true); setErr(''); setMsg('');
    api(`/teacher/comments?class_id=${classId}&arm_id=${armId}&term_id=${termId}`)
      .then((r) => setStudents(r.students))
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, [classId, armId, termId]);

  const setParam = (k: string, v: string) => { const n = new URLSearchParams(qs); n.set(k, v); setQs(n, { replace: true }); };
  const term = lookup?.terms.find((t: any) => String(t.id) === termId);

  const save = async (s: Stu) => {
    setSaving(s.id); setErr(''); setMsg('');
    try {
      await api('/teacher/comments', { body: { class_id: Number(classId), arm_id: Number(armId), term_id: Number(termId), student_id: s.id, teacher_comment: s.teacher_comment || '' } });
      setMsg(`Comment saved for ${s.full_name}.`);
    } catch (e: any) { setErr(e.message); } finally { setSaving(null); }
  };

  if (!lookup) return <Spinner />;

  return (
    <>
      <PageHead title="Class-teacher comments" sub={term ? `${termLabel(term.number)} · write the comment that prints on each report card` : 'Select the term, class and arm'} />

      <div className="mb-4 flex flex-wrap gap-2">
        <select value={termId} onChange={(e) => setParam('term', e.target.value)} className={INPUT}><option value="">Term…</option>{(lookup.terms || []).map((t: any) => { const s = lookup.sessions.find((x: any) => x.id === t.session_id); return <option key={t.id} value={t.id}>{s?.name} · {termLabel(t.number)}</option>; })}</select>
        <select value={classId} onChange={(e) => setParam('class', e.target.value)} className={INPUT}><option value="">Class…</option>{pairs.map((p: any) => <option key={p.class_id} value={p.class_id}>{p.class_name}</option>)}</select>
        <select value={armId} onChange={(e) => setParam('arm', e.target.value)} className={INPUT} disabled={!classId}><option value="">Arm…</option>{pairs.filter((p: any) => String(p.class_id) === classId).map((p: any) => <option key={p.arm_id} value={p.arm_id}>Arm {p.arm_name}</option>)}</select>
      </div>

      {err && <div className="mb-3"><Alert>{err}</Alert></div>}
      {msg && <div className="mb-3"><Alert kind="success">{msg}</Alert></div>}

      {!termId || !classId || !armId ? null : loading ? <Spinner /> : students.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted">No active students in this class arm.</Card>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted">You only see classes you teach. Saving a comment stores it on the student's result record; once the principal approves or results are published the field locks.</p>
          {students.map((s) => {
            const locked = s.status === 'approved' || s.status === 'published';
            return (
              <Card key={s.id} className="p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-text">{s.full_name}</p>
                    <p className="text-[11px] text-muted">{s.admission_no}{s.principal_comment ? ' · principal has also written a comment' : ''}</p>
                  </div>
                  {locked && <span className="rounded-full bg-bg px-2 py-0.5 text-[10px] font-bold uppercase text-muted">Locked</span>}
                </div>
                <div className="mt-2 flex gap-2">
                  <textarea
                    className={`${INPUT} min-h-[58px] flex-1`}
                    placeholder="e.g. A hardworking student who improved steadily this term."
                    value={s.teacher_comment || ''}
                    disabled={locked}
                    onChange={(e) => setStudents((ss) => ss.map((x) => x.id === s.id ? { ...x, teacher_comment: e.target.value } : x))}
                  />
                  <button disabled={locked || saving === s.id} onClick={() => save(s)} className="flex items-center gap-1.5 self-start rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-deep disabled:opacity-50">
                    <Save size={13} /> {saving === s.id ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
