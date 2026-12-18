import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, termLabel } from '../../lib/api';
import { PageHead, Card, Spinner, Alert } from '../admin/AdminLayout';
import TermClassArmPicker from './Picker';
import { Sparkles } from 'lucide-react';

/**
 * Report-card comments — generated automatically from each student's results.
 *
 * Nobody writes these by hand any more: the class-teacher remark and the
 * principal remark are derived from the term scores (see server/lib/comments),
 * refreshed whenever scores are saved, and locked once the principal approves.
 * This page is a read-only view so the form teacher can see what will print.
 */
interface Stu { id: number; admission_no: string; full_name: string; teacher_comment: string | null; principal_comment: string | null; status: string | null }

export default function Comments() {
  const [qs] = useSearchParams();
  const [lookup, setLookup] = useState<any>(null);
  const [students, setStudents] = useState<Stu[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const classId = qs.get('class') || '';
  const armId = qs.get('arm') || '';
  const termId = qs.get('term') || '';

  useEffect(() => { api('/structure/lookup').then(setLookup); }, []);

  const load = () => {
    if (!classId || !armId || !termId) return;
    setLoading(true); setErr('');
    api(`/teacher/comments?class_id=${classId}&arm_id=${armId}&term_id=${termId}`)
      .then((r) => setStudents(r.students))
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, [classId, armId, termId]);

  const term = lookup?.terms.find((t: any) => String(t.id) === termId);

  if (!lookup) return <Spinner />;

  return (
    <>
      <PageHead title="Report-card comments" sub={term ? `${termLabel(term.number)} · written automatically from each student's results` : 'Select the class'} />

      <div className="mb-4 flex flex-wrap gap-2">
        <TermClassArmPicker lookup={lookup} />
      </div>

      {err && <div className="mb-3"><Alert>{err}</Alert></div>}

      {!termId || !classId || !armId ? null : loading ? <Spinner /> : students.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted">No active students in this class.</Card>
      ) : (
        <div className="space-y-3">
          <div className="flex items-start gap-2 rounded-lg bg-brand/5 px-3 py-2 text-xs text-brand-ink">
            <Sparkles size={14} className="mt-0.5 shrink-0" />
            <p>Both comments below are <strong>generated automatically</strong> from each student's results — there is nothing to type. They update whenever scores change and lock once the principal approves the results.</p>
          </div>
          {students.map((s) => {
            const locked = s.status === 'approved' || s.status === 'published';
            return (
              <Card key={s.id} className="p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-text">{s.full_name}</p>
                    <p className="text-[11px] text-muted">{s.admission_no}</p>
                  </div>
                  {locked && <span className="rounded-full bg-bg px-2 py-0.5 text-[10px] font-bold uppercase text-muted">Locked</span>}
                </div>
                <div className="mt-2 space-y-1.5">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Class teacher</p>
                    <p className="text-sm text-text">{s.teacher_comment || '—'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Principal</p>
                    <p className="text-sm text-text">{s.principal_comment || '—'}</p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
