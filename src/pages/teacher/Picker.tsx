import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { termLabel } from '../../lib/api';
import { INPUT } from '../admin/Students';

/**
 * Term + Class + Arm picker shared by the teacher screens, driven by URL
 * params (term, class, arm). The term defaults to the current one, and the
 * arm question disappears when the class has a single arm (every class in
 * this school has just Arm A) — it is chosen automatically.
 */
export default function TermClassArmPicker({ lookup }: { lookup: any }) {
  const [qs, setQs] = useSearchParams();
  const termId = qs.get('term') || '';
  const classId = qs.get('class') || '';
  const armId = qs.get('arm') || '';

  // default the term to the current one
  useEffect(() => {
    if (!termId && lookup?.terms?.length) {
      const cur = lookup.terms.find((t: any) => t.is_current) || lookup.terms[0];
      const n = new URLSearchParams(qs);
      n.set('term', String(cur.id));
      setQs(n, { replace: true });
    }
  }, [lookup, termId, qs, setQs]);

  const classArms: any[] = lookup ? lookup.arms.filter((a: any) => String(a.class_id) === classId) : [];

  // single-arm class: pick the arm automatically
  useEffect(() => {
    if (classId && classArms.length === 1 && String(classArms[0].id) !== armId) {
      const n = new URLSearchParams(qs);
      n.set('arm', String(classArms[0].id));
      setQs(n, { replace: true });
    }
  }, [classId, armId, classArms, qs, setQs]);

  const changeClass = (v: string) => {
    const n = new URLSearchParams(qs);
    n.set('class', v);
    n.delete('arm');
    n.delete('subject');
    setQs(n, { replace: true });
  };

  return (
    <>
      <select value={termId} onChange={(e) => { const n = new URLSearchParams(qs); n.set('term', e.target.value); setQs(n, { replace: true }); }} className={INPUT}>
        <option value="">Term…</option>
        {(lookup?.terms || []).map((t: any) => {
          const s = lookup.sessions.find((x: any) => x.id === t.session_id);
          return <option key={t.id} value={t.id}>{s?.name} · {termLabel(t.number)}</option>;
        })}
      </select>
      <select value={classId} onChange={(e) => changeClass(e.target.value)} className={INPUT}>
        <option value="">Class…</option>
        {(lookup?.classes || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {classArms.length > 1 && (
        <select value={armId} onChange={(e) => { const n = new URLSearchParams(qs); n.set('arm', e.target.value); n.delete('subject'); setQs(n, { replace: true }); }} className={INPUT}>
          <option value="">Arm…</option>
          {classArms.map((a: any) => <option key={a.id} value={a.id}>Arm {a.name}</option>)}
        </select>
      )}
    </>
  );
}
