import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, termLabel } from '../../lib/api';
import { useAuth } from '../../App';
import { PageHead, Card, Spinner } from '../admin/AdminLayout';
import { ClipboardList, UserCheck, HeartHandshake } from 'lucide-react';

interface Pair { class_id: number; class_name: string; arm_id: number; arm_name: string; }
interface Assignment { class_id: number; arm_id: number | null; subject_id: number; subject_name: string; }

export default function TeacherHome() {
  const { me } = useAuth();
  const [lookup, setLookup] = useState<any>(null);
  const [termId, setTermId] = useState('');
  const [pairs, setPairs] = useState<Pair[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { api('/structure/lookup').then((l) => {
    setLookup(l);
    const cur = l.terms.find((t: any) => t.is_current) || l.terms[0];
    if (cur) setTermId(String(cur.id));
  }); }, []);

  useEffect(() => {
    if (!termId) return;
    setLoading(true);
    api(`/teacher/scope?term_id=${termId}`).then((r) => { setPairs(r.pairs); setAssignments(r.assignments || []); }).finally(() => setLoading(false));
  }, [termId]);

  const term = lookup?.terms.find((t: any) => String(t.id) === termId);
  const session = lookup?.sessions.find((s: any) => s.id === term?.session_id);

  return (
    <>
      <PageHead title="My Classes" sub={term ? `${session?.name} · ${termLabel(term.number)}` : ''} right={
        <select value={termId} onChange={(e) => setTermId(e.target.value)} className="rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none">
          {(lookup?.terms || []).map((t: any) => {
            const ses = lookup.sessions.find((s: any) => s.id === t.session_id);
            return <option key={t.id} value={t.id}>{ses?.name} · {termLabel(t.number)}</option>;
          })}
        </select>
      } />

      <Card className="mb-4 flex items-center gap-3 p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand/15 text-sm font-extrabold text-brand-ink">
          {(me?.full_name || '?').split(' ').map((w) => w[0]).slice(-2).join('').toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-extrabold text-text">Welcome back, {me?.full_name}</p>
          <p className="truncate text-xs text-muted">
            {assignments.length > 0
              ? `You are assigned to ${assignments.length} subject${assignments.length === 1 ? '' : 's'} across ${pairs.length} class${pairs.length === 1 ? '' : 'es'} this term.`
              : 'You are signed in to the staff portal.'}
          </p>
        </div>
      </Card>

      {loading ? <Spinner /> : pairs.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted">
          Nothing claimed yet. Open <Link to="/app/scores" className="font-semibold text-brand hover:underline">Score Entry</Link>, pick a class and the subject you teach, and it will appear here.
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {pairs.map((p) => {
            const mine = assignments.filter((a) => a.class_id === p.class_id && (a.arm_id === null || a.arm_id === p.arm_id));
            const multiArm = (lookup?.arms || []).filter((a: any) => a.class_id === p.class_id).length > 1;
            return (
              <Card key={`${p.class_id}:${p.arm_id}`} className="p-4">
                <p className="text-base font-extrabold text-text">{p.class_name} {multiArm && <span className="text-brand">Arm {p.arm_name}</span>}</p>
                {mine.length > 0 ? (
                  <ul className="mt-2 space-y-1.5">
                    {mine.map((a) => (
                      <li key={a.subject_id} className="flex items-center justify-between gap-2 text-sm">
                        <span className="text-muted">{a.subject_name}</span>
                        <Link to={`/app/scores?class=${p.class_id}&arm=${p.arm_id}&subject=${a.subject_id}&term=${termId}`} className="flex items-center gap-1 rounded-lg bg-brand/10 px-2.5 py-1 text-xs font-bold text-brand-ink hover:bg-brand hover:text-white"><ClipboardList size={12} /> Scores</Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-1 text-xs text-muted">No subjects yet — use Score Entry and choose the subject you teach.</p>}
                <div className="mt-3 flex gap-2 border-t border-line pt-3">
                  <Link to={`/app/scores?class=${p.class_id}&arm=${p.arm_id}&term=${termId}`} className="flex items-center gap-1 rounded-lg bg-brand/10 px-2.5 py-1.5 text-xs font-semibold text-brand-ink hover:bg-brand hover:text-white"><ClipboardList size={12} /> Score entry</Link>
                  <Link to={`/app/attendance?class=${p.class_id}&arm=${p.arm_id}&term=${termId}`} className="flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-text hover:border-brand"><UserCheck size={12} /> Attendance</Link>
                  <Link to={`/app/behaviour?class=${p.class_id}&arm=${p.arm_id}&term=${termId}`} className="flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-text hover:border-brand"><HeartHandshake size={12} /> Behaviour</Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
