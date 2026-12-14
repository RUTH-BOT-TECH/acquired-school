import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, termLabel } from '../../lib/api';
import { PageHead, Card, Spinner, Alert } from '../admin/AdminLayout';
import { INPUT } from '../admin/Students';
import { Save } from 'lucide-react';

interface Item { id: number; domain: 'affective' | 'psychomotor'; item: string; ord: number }

export default function Behaviour() {
  const [qs, setQs] = useSearchParams();
  const [lookup, setLookup] = useState<any>(null);
  const [pairs, setPairs] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [studentId, setStudentId] = useState('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const classId = qs.get('class') || '';
  const armId = qs.get('arm') || '';
  const termId = qs.get('term') || '';

  useEffect(() => { api('/structure/lookup').then(setLookup); }, []);
  useEffect(() => { if (termId) api(`/teacher/scope?term_id=${termId}`).then((r) => setPairs(r.pairs)); }, [termId]);

  const load = () => {
    if (!classId || !armId || !termId) return;
    setLoading(true); setErr('');
    api(`/teacher/behaviour?class_id=${classId}&arm_id=${armId}&term_id=${termId}`)
      .then((r) => {
        setStudents(r.students); setItems(r.items);
        const map: Record<string, number> = {};
        for (const x of r.ratings) map[`${x.student_id}:${x.item_id}`] = x.rating;
        setRatings(map);
        setStudentId((id) => id || (r.students[0]?.id ? String(r.students[0].id) : ''));
      })
      .catch((e) => setErr(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, [classId, armId, termId]);

  const affective = useMemo(() => items.filter((i) => i.domain === 'affective'), [items]);
  const psychomotor = useMemo(() => items.filter((i) => i.domain === 'psychomotor'), [items]);

  const rate = (itemId: number, v: number) => setRatings((r) => ({ ...r, [`${studentId}:${itemId}`]: v }));

  const save = async () => {
    if (!studentId) return;
    setErr(''); setMsg(''); setBusy(true);
    try {
      const records = items
        .map((it) => ({ student_id: Number(studentId), item_id: it.id, rating: ratings[`${studentId}:${it.id}`] }))
        .filter((r) => r.rating);
      await api('/teacher/behaviour', { body: { class_id: Number(classId), arm_id: Number(armId), term_id: Number(termId), records } });
      setMsg('Assessment saved for this student. Choose the next student to continue.');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const setParam = (k: string, v: string) => { const n = new URLSearchParams(qs); n.set(k, v); setQs(n, { replace: true }); };
  const term = lookup?.terms.find((t: any) => String(t.id) === termId);

  if (!lookup) return <Spinner />;

  return (
    <>
      <PageHead title="Behaviour Ratings" sub={term ? `${termLabel(term.number)} — rate each student 1 to 5 (5 = Excellent)` : ''} />

      <div className="mb-4 flex flex-wrap gap-2">
        <select value={termId} onChange={(e) => setParam('term', e.target.value)} className={INPUT}><option value="">Term…</option>{(lookup.terms || []).map((t: any) => { const s = lookup.sessions.find((x: any) => x.id === t.session_id); return <option key={t.id} value={t.id}>{s?.name} · {termLabel(t.number)}</option>; })}</select>
        <select value={classId} onChange={(e) => setParam('class', e.target.value)} className={INPUT}><option value="">Class…</option>{pairs.map((p: any) => <option key={p.class_id} value={p.class_id}>{p.class_name}</option>)}</select>
        <select value={armId} onChange={(e) => setParam('arm', e.target.value)} className={INPUT} disabled={!classId}><option value="">Arm…</option>{pairs.filter((p: any) => String(p.class_id) === classId).map((p: any) => <option key={p.arm_id} value={p.arm_id}>Arm {p.arm_name}</option>)}</select>
        <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className={INPUT} disabled={!students.length}><option value="">Student…</option>{students.map((s: any) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select>
      </div>

      {err && <div className="mb-3"><Alert>{err}</Alert></div>}
      {msg && <div className="mb-3"><Alert kind="success">{msg}</Alert></div>}

      {loading ? <Spinner /> : studentId ? (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <RatingBlock title="Affective domain" items={affective} studentId={studentId} ratings={ratings} rate={rate} />
            <RatingBlock title="Psychomotor skills" items={psychomotor} studentId={studentId} ratings={ratings} rate={rate} />
          </div>
          <div className="mt-4 flex justify-end">
            <button disabled={busy} onClick={save} className="flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-deep disabled:opacity-60"><Save size={15} /> {busy ? 'Saving…' : 'Save this student’s assessment'}</button>
          </div>
        </>
      ) : (classId && armId && termId ? <Card className="p-6 text-center text-sm text-muted">No students in this class arm.</Card> : null)}
    </>
  );
}

function RatingBlock({ title, items, studentId, ratings, rate }: { title: string; items: Item[]; studentId: string; ratings: Record<string, number>; rate: (id: number, v: number) => void }) {
  return (
    <Card className="overflow-hidden">
      <div className="bg-brand px-4 py-2 text-xs font-bold uppercase tracking-wider text-white">{title}</div>
      <ul className="divide-y divide-line/60">
        {items.map((it) => (
          <li key={it.id} className="flex items-center justify-between px-4 py-2.5">
            <span className="text-sm text-text">{it.item}</span>
            <span className="flex gap-1">
              {[1, 2, 3, 4, 5].map((v) => (
                <button key={v} onClick={() => rate(it.id, v)} title={`${v} — ${['Poor', 'Fair', 'Good', 'Very Good', 'Excellent'][v - 1]}`} className={`h-7 w-7 rounded-full text-xs font-bold ${ratings[`${studentId}:${it.id}`] === v ? 'bg-brand text-white' : 'bg-bg text-muted hover:bg-line/60'}`}>{v}</button>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
