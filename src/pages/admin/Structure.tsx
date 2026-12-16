import { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { PageHead, Card, Spinner, Alert } from './AdminLayout';
import { Modal, Field, INPUT } from './Students';
import { Plus } from 'lucide-react';

export default function Structure() {
  const [lookup, setLookup] = useState<any>(null);
  const [pairs, setPairs] = useState<{ class_id: number; subject_id: number; department_id?: number | null }[]>([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [showClass, setShowClass] = useState(false);
  const [showSubject, setShowSubject] = useState(false);
  const [classId, setClassId] = useState('');
  const [armName, setArmName] = useState('');
  const [deptId, setDeptId] = useState(0); // 0 = subjects for everyone (core)

  const load = () => {
    Promise.all([api('/structure/lookup'), api('/structure/class-subjects')])
      .then(([l, p]) => { setLookup(l); setPairs(p.pairs); })
      .catch((e) => setErr(e.message));
  };
  useEffect(load, []);

  if (err) return <Alert>{err}</Alert>;
  if (!lookup) return <Spinner />;

  const has = (cid: number, sid: number) => pairs.some((p) =>
    p.class_id === cid && p.subject_id === sid && (deptId ? p.department_id === deptId : !p.department_id));
  const current = lookup.sessions.find((s: any) => s.is_current);

  const toggle = async (class_id: number, subject_id: number) => {
    const enabled = !has(class_id, subject_id);
    await api('/structure/class-subjects/toggle', { body: { class_id, subject_id, enabled, department_id: deptId || undefined } });
    setPairs((ps) => enabled
      ? [...ps, { class_id, subject_id, department_id: deptId || null }]
      : ps.filter((p) => !(p.class_id === class_id && p.subject_id === subject_id && (deptId ? p.department_id === deptId : !p.department_id))));
  };

  const addArm = async () => {
    if (!classId || !armName.trim()) return;
    try { await api(`/structure/classes/${classId}/arms`, { body: { name: armName.trim() } }); setMsg('Arm added'); setArmName(''); load(); }
    catch (e: any) { setErr(e.message); }
  };

  const addClass = async (name: string, section: string, ord: string) => {
    try { await api('/structure/classes', { body: { name, section, ord: Number(ord) } }); setShowClass(false); setMsg('Class created'); load(); }
    catch (e: any) { setErr(e.message); }
  };

  return (
    <>
      <PageHead title="Classes & Subjects" sub={`Session ${current?.name || '—'} · toggle the subjects each class offers`} right={
        <div className="flex gap-2">
          <button onClick={() => setShowClass(true)} className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-text hover:border-brand"><Plus size={14} /> New class</button>
          <button onClick={() => setShowSubject(true)} className="flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-deep"><Plus size={14} /> New subject</button>
        </div>
      } />
      {msg && <div className="mb-3"><Alert kind="success">{msg}</Alert></div>}

      <Card className="mb-4 p-4">
        <h2 className="text-sm font-bold text-text">Class arms</h2>
        <p className="mt-0.5 text-xs text-muted">Every class starts with arm A. Add B, C… where a class is split into arms. Tap <b>Visible / Hidden</b> to switch a class on or off the portal — teachers and students only see classes that are on.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {lookup.classes.map((c: any) => (
            <div key={c.id} className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs ${c.hidden ? 'border-dashed border-line opacity-75' : 'border-line'}`}>
              <span className="font-bold text-text">{c.name}</span>
              {lookup.arms.filter((a: any) => a.class_id === c.id).map((a: any) => (
                <span key={a.id} className="rounded-full bg-brand/10 px-2 py-0.5 font-semibold text-brand-ink">{a.name}</span>
              ))}
              <button
                onClick={async () => {
                  try {
                    await api(`/structure/classes/${c.id}`, { method: 'PUT', body: { hidden: !c.hidden } });
                    setMsg(`${c.name} is now ${c.hidden ? 'ON the portal' : 'hidden from the portal'}`);
                    load();
                  } catch (e: any) { setErr(e.message); }
                }}
                title={c.hidden ? 'Hidden — tap to switch this class ON the portal' : 'Visible — tap to hide this class from the portal'}
                className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${c.hidden ? 'border border-dashed border-line text-muted' : 'bg-brand/10 text-brand-ink'}`}
              >
                {c.hidden ? 'Hidden' : 'Visible'}
              </button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select value={classId} onChange={(e) => setClassId(e.target.value)} className={`${INPUT} max-w-[160px]`}>
            <option value="">Class…</option>
            {lookup.classes.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input value={armName} onChange={(e) => setArmName(e.target.value.toUpperCase().slice(0, 2))} placeholder="Arm e.g. B" className={`${INPUT} max-w-[110px]`} />
          <button onClick={addArm} disabled={!classId || !armName.trim()} className="rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Add arm</button>
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-sm font-bold text-text">Subject mapping</h2>
          <span className="text-xs text-muted">{lookup.subjects.length} subjects · tick what each group is taught</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <span className="text-xs font-semibold text-muted">These subjects are for:</span>
          <button type="button" onClick={() => setDeptId(0)} className={`rounded-full px-3 py-1.5 text-[11px] font-semibold ${deptId === 0 ? 'bg-brand text-white' : 'border border-line text-muted'}`}>Everyone (core subjects)</button>
          {(lookup.departments || []).map((d: any) => (
            <button key={d.id} type="button" onClick={() => setDeptId(d.id)} className={`rounded-full px-3 py-1.5 text-[11px] font-semibold ${deptId === d.id ? 'bg-brand text-white' : 'border border-line text-muted'}`}>{d.name} department</button>
          ))}
          <span className="text-[11px] text-muted">Core subjects show on every report card; a department's extra subjects only on that department's students (SS).</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
                <th className="sticky left-0 bg-surface px-4 py-2.5 font-bold">Subject</th>
                {lookup.classes.map((c: any) => <th key={c.id} className="px-1 py-2.5 text-center font-bold">{c.name.replace('Basic ', 'B').replace('JSS ', 'J').replace('SS ', 'S')}</th>)}
              </tr>
            </thead>
            <tbody>
              {lookup.subjects.map((s: any) => (
                <tr key={s.id} className="border-b border-line/60 last:border-0">
                  <td className="sticky left-0 bg-surface px-4 py-2 font-medium text-text">{s.name}</td>
                  {lookup.classes.map((c: any) => (
                    <td key={c.id} className="px-1 py-2 text-center">
                      <input type="checkbox" checked={has(c.id, s.id)} onChange={() => toggle(c.id, s.id)} className="h-4 w-4 cursor-pointer accent-[#0b5cab]" aria-label={`${s.name} in ${c.name}`} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {showClass && (
        <Modal title="Create a class" onClose={() => setShowClass(false)}>
          <NewClass onDone={addClass} onClose={() => setShowClass(false)} />
        </Modal>
      )}
      {showSubject && (
        <Modal title="Create a subject" onClose={() => setShowSubject(false)}>
          <NewSubject classes={lookup.classes} onDone={() => { setShowSubject(false); setMsg('Subject created'); load(); }} onClose={() => setShowSubject(false)} />
        </Modal>
      )}
    </>
  );
}

function NewClass({ onDone, onClose }: { onDone: (n: string, s: string, o: string) => void; onClose: () => void }) {
  const [name, setName] = useState(''); const [section, setSection] = useState('primary'); const [ord, setOrd] = useState('50');
  return (
    <div className="space-y-3">
      <Field label="Class name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. JSS 4" className={INPUT} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Section"><select value={section} onChange={(e) => setSection(e.target.value)} className={INPUT}><option value="primary">Primary</option><option value="junior">Junior Secondary</option><option value="senior">Senior Secondary</option></select></Field>
        <Field label="Order"><input type="number" value={ord} onChange={(e) => setOrd(e.target.value)} className={INPUT} /></Field>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
        <button disabled={!name.trim()} onClick={() => onDone(name.trim(), section, ord)} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Create class</button>
      </div>
    </div>
  );
}

function NewSubject({ classes, onDone, onClose }: { classes: any[]; onDone: () => void; onClose: () => void }) {
  const [name, setName] = useState(''); const [code, setCode] = useState('');
  const [picked, setPicked] = useState<number[]>([]);
  const [err, setErr] = useState('');
  const toggle = (id: number) => setPicked((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);
  const save = async () => {
    if (!name.trim()) return setErr('Enter the subject name');
    try { await api('/structure/subjects', { body: { name: name.trim(), code, class_ids: picked } }); onDone(); }
    catch (e: any) { setErr(e instanceof ApiError ? e.message : 'Could not create'); }
  };
  return (
    <div className="space-y-3">
      {err && <Alert>{err}</Alert>}
      <div className="grid grid-cols-[1fr_90px] gap-3">
        <Field label="Subject name *"><input value={name} onChange={(e) => setName(e.target.value)} className={INPUT} /></Field>
        <Field label="Code"><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 6))} className={INPUT} /></Field>
      </div>
      <div>
        <p className="mb-1 text-xs font-bold uppercase tracking-wider text-muted">Offer in classes (optional)</p>
        <div className="flex flex-wrap gap-1.5">
          {classes.map((c) => (
            <button key={c.id} type="button" onClick={() => toggle(c.id)} className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${picked.includes(c.id) ? 'bg-brand text-white' : 'border border-line text-muted'}`}>{c.name}</button>
          ))}
        </div>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
        <button onClick={save} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">Create subject</button>
      </div>
    </div>
  );
}
