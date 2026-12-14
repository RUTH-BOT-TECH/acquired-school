import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, termLabel } from '../../lib/api';
import { PageHead, Card, Spinner, Alert } from '../admin/AdminLayout';
import { INPUT } from '../admin/Students';
import { Save, CheckCircle2 } from 'lucide-react';

const STATUSES = ['present', 'absent', 'late', 'excused'] as const;
type Status = typeof STATUSES[number];
const LABEL: Record<Status, string> = { present: 'Present', absent: 'Absent', late: 'Late', excused: 'Excused' };
const CLS: Record<Status, string> = {
  present: 'bg-good text-white', absent: 'bg-bad text-white', late: 'bg-warn text-white', excused: 'bg-brand-ink text-white',
};

interface Stu { id: number; admission_no: string; full_name: string; status: Status | null; summary: { present: number; absent: number; late: number; days: number } }

export default function Attendance() {
  const [qs, setQs] = useSearchParams();
  const [lookup, setLookup] = useState<any>(null);
  const [pairs, setPairs] = useState<any[]>([]);
  const [students, setStudents] = useState<Stu[]>([]);
  const [day, setDay] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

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
    api(`/teacher/attendance?class_id=${classId}&arm_id=${armId}&term_id=${termId}&day=${day}`)
      .then((r) => setStudents(r.students)).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, [classId, armId, termId, day]);

  const mark = (sid: number, status: Status) => {
    setStudents((ss) => ss.map((s) => s.id === sid ? { ...s, status: s.status === status ? null : status } : s));
  };
  const markAll = (status: Status) => setStudents((ss) => ss.map((s) => ({ ...s, status })));

  const save = async () => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      const records = students.filter((s) => s.status).map((s) => ({ student_id: s.id, status: s.status }));
      if (!records.length) { setErr('Mark at least one student first'); setBusy(false); return; }
      await api('/teacher/attendance', { body: { class_id: Number(classId), arm_id: Number(armId), term_id: Number(termId), day, records } });
      setMsg('Attendance saved'); load();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const setParam = (k: string, v: string) => { const n = new URLSearchParams(qs); n.set(k, v); setQs(n, { replace: true }); };
  const term = lookup?.terms.find((t: any) => String(t.id) === termId);
  const pairOptions = pairs;

  if (!lookup) return <Spinner />;

  return (
    <>
      <PageHead title="Attendance" sub={term ? `${termLabel(term.number)} · tap a student to cycle status` : ''} />

      <div className="mb-4 flex flex-wrap gap-2">
        <select value={termId} onChange={(e) => setParam('term', e.target.value)} className={INPUT}><option value="">Term…</option>{(lookup.terms || []).map((t: any) => { const s = lookup.sessions.find((x: any) => x.id === t.session_id); return <option key={t.id} value={t.id}>{s?.name} · {termLabel(t.number)}</option>; })}</select>
        <select value={classId} onChange={(e) => setParam('class', e.target.value)} className={INPUT}><option value="">Class…</option>{pairOptions.map((p: any) => <option key={p.class_id} value={p.class_id}>{p.class_name}</option>)}</select>
        <select value={armId} onChange={(e) => setParam('arm', e.target.value)} className={INPUT} disabled={!classId}><option value="">Arm…</option>{pairOptions.filter((p: any) => String(p.class_id) === classId).map((p: any) => <option key={p.arm_id} value={p.arm_id}>Arm {p.arm_name}</option>)}</select>
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={INPUT} />
      </div>

      {err && <div className="mb-3"><Alert>{err}</Alert></div>}
      {msg && <div className="mb-3"><Alert kind="success">{msg}</Alert></div>}

      {loading ? <Spinner /> : students.length === 0 ? (
        classId && armId ? <Card className="p-6 text-center text-sm text-muted">No active students in this class arm.</Card> : null
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            {STATUSES.map((s) => (
              <button key={s} onClick={() => markAll(s)} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-text hover:border-brand">All {LABEL[s].toLowerCase()}</button>
            ))}
          </div>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-line/60">
              {students.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-text">{s.full_name}</p>
                    <p className="text-[11px] text-muted">{s.admission_no} · term: {s.summary.present}P {s.summary.absent}A {s.summary.late}L of {s.summary.days} days</p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {STATUSES.map((st) => (
                      <button key={st} onClick={() => mark(s.id, st)} title={LABEL[st]} className={`rounded-md px-2.5 py-1.5 text-[11px] font-bold transition ${s.status === st ? CLS[st] : 'bg-bg text-muted hover:bg-line/50'}`}>
                        {LABEL[st][0]}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          <div className="mt-4 flex justify-end">
            <button disabled={busy} onClick={save} className="flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-deep disabled:opacity-60"><Save size={15} /> {busy ? 'Saving…' : 'Save attendance for this day'}</button>
          </div>
        </>
      )}
    </>
  );
}
