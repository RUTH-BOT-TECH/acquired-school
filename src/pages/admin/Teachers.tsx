import { useEffect, useMemo, useState } from 'react';
import { api, ApiError, fmtDate } from '../../lib/api';
import { PageHead, Card, Spinner, Alert, Empty } from './AdminLayout';
import { Modal, Field, INPUT } from './Students';
import { UserPlus, KeyRound, Plus, X, ShieldCheck, Copy, Check, Trash2 } from 'lucide-react';

interface Teacher { id: number; username: string; full_name: string; role: string; email?: string; phone?: string; staff_no?: string; active: boolean; last_login_at?: string; assignments: number }
interface FormTeacher { session_id: number; class_id: number; class_name: string; arm_id: number; arm_name: string; teacher_id: number; teacher_name: string }
interface Assignment { id: number; teacher_id: number; teacher_name: string; subject_id: number; subject_name: string; class_id: number; class_name: string; arm_id?: number | null; arm_name?: string | null; session_id: number }

export default function Teachers() {
  const [rows, setRows] = useState<Teacher[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [lookup, setLookup] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showBulk, setShowBulk] = useState(false);
  const [issuing, setIssuing] = useState<{ name: string; username: string; password: string } | null>(null);
  const [assignFor, setAssignFor] = useState<Teacher | null>(null);
  const [formTeachers, setFormTeachers] = useState<FormTeacher[]>([]);
  const [formFor, setFormFor] = useState<Teacher | null>(null);
  const [pairs, setPairs] = useState<any[]>([]);

  const load = () => {
    setLoading(true); setErr('');
    Promise.all([api('/admin/teachers'), api('/admin/assignments'), api('/admin/form-teachers')])
      .then(([t, a, f]) => { setRows(t.teachers); setAssignments(a.assignments); setFormTeachers(f.form_teachers); })
      .catch((e) => setErr(e.message)).finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
    api('/structure/lookup').then(setLookup);
    api('/structure/class-subjects').then((r) => setPairs(r.pairs || [])).catch(() => setPairs([]));
  }, []);

  const removeAssignment = async (id: number) => {
    await api(`/admin/assignments/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <>
      <PageHead title="Teachers" sub={`${rows.length} teacher account${rows.length === 1 ? '' : 's'} · only the admin and the principal create accounts — nobody signs up themselves`} right={
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setShowBulk(true)} className="flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-text hover:border-brand">Add many at once</button>
          <button onClick={() => setShowNew(true)} className="flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-deep"><UserPlus size={15} /> Create teacher account</button>
        </div>
      } />
      {err && <div className="mb-3"><Alert>{err}</Alert></div>}

      {loading ? <Spinner /> : rows.length === 0 ? (
        <Empty>No teachers yet. Create the first teacher account to get started.</Empty>
      ) : (
        <div className="space-y-3">
          {rows.map((t) => {
            const mine = assignments.filter((a) => a.teacher_id === t.id);
            return (
              <Card key={t.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-text">{t.full_name}{t.role === 'principal' && <span className="ml-2 rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-semibold text-brand">PRINCIPAL</span>}{!t.active && <span className="ml-2 rounded-full bg-bg px-2 py-0.5 text-[10px] font-semibold text-muted">INACTIVE</span>}</p>
                    <p className="text-xs text-muted">@{t.username} · {t.staff_no || 'No staff no.'} · Last login {t.last_login_at ? fmtDate(t.last_login_at) : 'never'}</p>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => setAssignFor(t)} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-brand hover:border-brand">Assign subjects</button>
                    <button onClick={() => setFormFor(t)} className="flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-text hover:border-brand"><ShieldCheck size={13} /> Form teacher</button>
                    <button onClick={async () => {
                      if (!confirm(`Reset the password for ${t.full_name}? A temporary password will be generated and they will be asked to change it at next login.`)) return;
                      try {
                        const r = await api(`/admin/teachers/${t.id}`, { method: 'PUT', body: { reset_password: true } });
                        alert(`Temporary password for ${t.full_name}:\n\n${r.initial_password}\n\nGive it to them — they will be asked to change it at first login.`);
                      } catch (e: any) { alert(e.message); }
                    }} className="flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-text hover:border-brand"><KeyRound size={13} /> Reset password</button>
                    <button onClick={async () => { await api(`/admin/teachers/${t.id}`, { method: 'PUT', body: { active: !t.active } }); load(); }} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-text hover:border-brand">{t.active ? 'Deactivate' : 'Reactivate'}</button>
                    <button onClick={async () => {
                      if (!confirm(`Delete ${t.full_name} completely?\n\nThe account will be removed for good. Marks they already entered stay on the report cards.`)) return;
                      try { await api(`/admin/teachers/${t.id}`, { method: 'DELETE' }); load(); } catch (e: any) { alert(e.message); }
                    }} className="flex items-center gap-1 rounded-lg border border-bad/40 px-3 py-1.5 text-xs font-semibold text-bad hover:bg-bad/5"><Trash2 size={13} /> Delete</button>
                  </div>
                </div>
                {formTeachers.some((f) => f.teacher_id === t.id) && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {formTeachers.filter((f) => f.teacher_id === t.id).map((f) => (
                      <span key={`${f.class_id}:${f.arm_id}`} className="inline-flex items-center gap-1.5 rounded-full bg-good/10 py-1 pl-2.5 pr-1.5 text-[11px] font-semibold text-good">
                        <ShieldCheck size={12} /> Form teacher · {f.class_name} {f.arm_name}
                        <button onClick={async () => { await api(`/admin/form-teachers/${f.class_id}/${f.arm_id}?session_id=${f.session_id}`, { method: 'DELETE' }); load(); }} className="rounded-full p-0.5 hover:bg-good/20" aria-label="Clear form teacher"><X size={11} /></button>
                      </span>
                    ))}
                  </div>
                )}
                {mine.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {mine.map((a) => (
                      <span key={a.id} className="inline-flex items-center gap-1.5 rounded-full bg-brand/10 py-1 pl-2.5 pr-1.5 text-[11px] font-semibold text-brand-ink">
                        {a.subject_name} · {a.class_name} {a.arm_name || '(all arms)'}
                        <button onClick={() => removeAssignment(a.id)} className="rounded-full p-0.5 hover:bg-brand/20" aria-label="Remove"><X size={11} /></button>
                      </span>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {showNew && (
        <Modal title="Create teacher account" onClose={() => setShowNew(false)}>
          <NewTeacher onClose={() => setShowNew(false)} onDone={(cred) => { setShowNew(false); setIssuing(cred); load(); }} />
        </Modal>
      )}
      {issuing && (
        <Modal title="Teacher account created" onClose={() => setIssuing(null)}>
          <Alert kind="success">Copy these sign-in details now — the password is shown only once.</Alert>
          <dl className="mt-3 space-y-2 rounded-xl bg-bg p-4 text-sm">
            <div><dt className="text-xs font-bold uppercase text-muted">Name</dt><dd className="font-semibold">{issuing.name}</dd></div>
            <div><dt className="text-xs font-bold uppercase text-muted">Username</dt><dd className="font-mono font-semibold">{issuing.username}</dd></div>
            <div><dt className="text-xs font-bold uppercase text-muted">Initial password</dt><dd className="font-mono font-semibold">{issuing.password}</dd></div>
          </dl>
          <p className="mt-2 text-xs text-muted">The teacher will be asked to set their own password after first sign-in.</p>
          <div className="mt-4 flex justify-end"><button onClick={() => setIssuing(null)} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">Done</button></div>
        </Modal>
      )}
      {showBulk && (
        <Modal title="Add many teachers at once" onClose={() => { setShowBulk(false); load(); }}>
          <BulkAddTeachers />
          <div className="mt-4 flex justify-end"><button onClick={() => { setShowBulk(false); load(); }} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">Close</button></div>
        </Modal>
      )}
      {assignFor && lookup && (
        <Modal title={`Assign subjects — ${assignFor.full_name}`} onClose={() => setAssignFor(null)}>
          <AssignForm teacher={assignFor} lookup={lookup} pairs={pairs} onDone={() => { setAssignFor(null); load(); }} />
        </Modal>
      )}
      {formFor && lookup && (
        <Modal title={`Form teacher — ${formFor.full_name}`} onClose={() => setFormFor(null)}>
          <FormTeacherForm teacher={formFor} lookup={lookup} onDone={() => { setFormFor(null); load(); }} />
        </Modal>
      )}
    </>
  );
}

function NewTeacher({ onClose, onDone }: { onClose: () => void; onDone: (c: { name: string; username: string; password: string }) => void }) {
  const [f, setF] = useState({ full_name: '', username: '', password: '', email: '', phone: '', staff_no: '', role: 'teacher' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (!f.full_name.trim() || !f.username.trim()) return setErr('Name and username are required');
    setBusy(true);
    try {
      const r = await api('/admin/teachers', { body: f });
      onDone({ name: f.full_name, username: r.username, password: f.password || r.initial_password });
    } catch (er) { setErr(er instanceof ApiError ? er.message : 'Could not create'); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      {err && <Alert>{err}</Alert>}
      <Field label="Full name *"><input value={f.full_name} onChange={(e) => set('full_name', e.target.value)} className={INPUT} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Username *"><input value={f.username} onChange={(e) => set('username', e.target.value.toLowerCase().replace(/\s+/g, ''))} placeholder="e.g. ada.obi" className={INPUT} /></Field>
        <Field label="Staff number"><input value={f.staff_no} onChange={(e) => set('staff_no', e.target.value)} className={INPUT} /></Field>
      </div>
      <Field label="Role">
        <select value={f.role} onChange={(e) => set('role', e.target.value)} className={INPUT}>
          <option value="teacher">Teacher</option>
          <option value="principal">Principal</option>
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Email"><input value={f.email} onChange={(e) => set('email', e.target.value)} className={INPUT} /></Field>
        <Field label="Phone"><input value={f.phone} onChange={(e) => set('phone', e.target.value)} className={INPUT} /></Field>
      </div>
      <Field label="Initial password (leave blank to auto-generate)"><input value={f.password} onChange={(e) => set('password', e.target.value)} className={INPUT} placeholder="min 8 characters" /></Field>
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
        <button disabled={busy} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy ? 'Creating…' : 'Create account'}</button>
      </div>
    </form>
  );
}

function AssignForm({ teacher, lookup, pairs, onDone }: { teacher: Teacher; lookup: any; pairs: any[]; onDone: () => void }) {
  const [subjectId, setSubjectId] = useState('');
  const [classId, setClassId] = useState('');
  const [armId, setArmId] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const current = lookup.sessions.find((s: any) => s.is_current);

  const armOptions = useMemo(() => lookup.arms.filter((a: any) => a.class_id === Number(classId)), [lookup, classId]);

  // Only subjects the chosen class actually offers (its curriculum) — JSS must
  // never be offered Biology and friends. A subject mapped to the class through
  // several departments (Economics in SS) shows once.
  const subjectOptions = useMemo(() => {
    const ids: number[] = [];
    for (const p of pairs || []) {
      if (String(p.class_id) === classId && !ids.includes(p.subject_id)) ids.push(p.subject_id);
    }
    if (!ids.length) return lookup.subjects;
    return ids.map((id) => lookup.subjects.find((s: any) => s.id === id)).filter(Boolean);
  }, [pairs, classId, lookup]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (!subjectId || !classId) return setErr('Choose a class and a subject');
    setBusy(true);
    try {
      await api('/admin/assignments', { body: { teacher_id: teacher.id, subject_id: Number(subjectId), class_id: Number(classId), arm_id: armId ? Number(armId) : null, session_id: current?.id } });
      onDone();
    } catch (er) { setErr(er instanceof ApiError ? er.message : 'Could not assign'); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      {err && <Alert>{err}</Alert>}
      <p className="text-xs text-muted">The teacher will see this subject's score sheet for the selected class {current ? `in ${current.name}` : ''}.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Class *">
          <select value={classId} onChange={(e) => { const v = e.target.value; setClassId(v); setSubjectId(''); const opts = lookup.arms.filter((a: any) => a.class_id === Number(v)); setArmId(opts.length === 1 ? String(opts[0].id) : ''); }} className={INPUT}>
            <option value="">Select…</option>
            {lookup.classes.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        {armOptions.length !== 1 && (
        <Field label="Arm (optional)">
          <select value={armId} onChange={(e) => setArmId(e.target.value)} className={INPUT} disabled={!classId}>
            <option value="">Whole class (all arms)</option>
            {armOptions.map((a: any) => <option key={a.id} value={a.id}>Arm {a.name}</option>)}
          </select>
        </Field>
        )}
      </div>
      <Field label="Subject *">
        <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className={INPUT} disabled={!classId}>
          <option value="">{classId ? 'Select subject…' : 'Pick a class first'}</option>
          {subjectOptions.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </Field>
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onDone} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
        <button disabled={busy} className="flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"><Plus size={14} /> {busy ? 'Assigning…' : 'Assign'}</button>
      </div>
    </form>
  );
}

function FormTeacherForm({ teacher, lookup, onDone }: { teacher: Teacher; lookup: any; onDone: () => void }) {
  const [classId, setClassId] = useState('');
  const [armId, setArmId] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const current = lookup.sessions.find((s: any) => s.is_current);
  const armOptions = useMemo(() => lookup.arms.filter((a: any) => a.class_id === Number(classId)), [lookup, classId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (!classId || !armId) return setErr('Choose a class and an arm');
    setBusy(true);
    try {
      await api('/admin/form-teachers', { body: { class_id: Number(classId), arm_id: Number(armId), teacher_id: teacher.id, session_id: current?.id } });
      onDone();
    } catch (er) { setErr(er instanceof ApiError ? er.message : 'Could not set form teacher'); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      {err && <Alert>{err}</Alert>}
      <p className="text-xs text-muted">The form teacher can write the class-teacher comment on report cards for this class arm{current ? ` in ${current.name}` : ''}. If a class arm already has one, it is replaced.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Class *">
          <select value={classId} onChange={(e) => { const v = e.target.value; setClassId(v); const opts = lookup.arms.filter((a: any) => a.class_id === Number(v)); setArmId(opts.length === 1 ? String(opts[0].id) : ''); }} className={INPUT}>
            <option value="">Select…</option>
            {lookup.classes.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        {armOptions.length !== 1 && (
        <Field label="Arm *">
          <select value={armId} onChange={(e) => setArmId(e.target.value)} className={INPUT} disabled={!classId}>
            <option value="">Select…</option>
            {armOptions.map((a: any) => <option key={a.id} value={a.id}>Arm {a.name}</option>)}
          </select>
        </Field>
        )}
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onDone} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
        <button disabled={busy} className="flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"><ShieldCheck size={14} /> {busy ? 'Saving…' : 'Set form teacher'}</button>
      </div>
    </form>
  );
}

/** Bulk-create teacher accounts from pasted lines: "Full name, username"
 *  (username optional — one is generated). Shows a copyable credentials list. */
function BulkAddTeachers() {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<{ name: string; username: string; password: string; error?: string }[] | null>(null);
  const [copied, setCopied] = useState(false);

  const deriveUsername = (fullName: string) => {
    const parts = fullName.toLowerCase().replace(/[^a-z\s-]/g, '').trim().split(/[\s-]+/).filter(Boolean);
    if (!parts.length) return 't.staff';
    const last = parts[parts.length - 1];
    const first = parts[0][0] || 't';
    return `${first}.${last}`.slice(0, 28);
  };

  const run = async () => {
    setBusy(true); setCopied(false);
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    const out: { name: string; username: string; password: string; error?: string }[] = [];
    for (const line of lines) {
      const [namePart, userPart] = line.split(',');
      const name = (namePart || '').trim();
      if (!name) continue;
      let username = (userPart || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
      if (!username) username = deriveUsername(name);
      let done = false;
      for (let attempt = 0; attempt < 5 && !done; attempt++) {
        const candidate = attempt === 0 ? username : `${username}${attempt + 1}`;
        try {
          const r = await api('/admin/teachers', { method: 'POST', body: { full_name: name, username: candidate } });
          out.push({ name, username: r.username, password: r.initial_password || '' });
          done = true;
        } catch (e) {
          const msg = e instanceof ApiError ? e.message : 'Could not create';
          if (msg.includes('username is taken') && attempt < 4) continue;
          out.push({ name, username: candidate, password: '', error: msg });
          done = true;
        }
      }
    }
    setResults(out);
    setBusy(false);
  };

  const copyAll = async () => {
    if (!results) return;
    const body = results.map((r) => `${r.name}\t${r.username}\t${r.password || r.error || ''}`).join('\n');
    try { await navigator.clipboard.writeText(`Name\tUsername\tPassword\n${body}`); setCopied(true); } catch { /* clipboard unavailable */ }
  };

  if (results) {
    return (
      <div>
        <Alert kind="success">{results.filter((r) => !r.error).length} account{results.length === 1 ? '' : 's'} created. Copy these details now — passwords are shown only once.</Alert>
        <div className="mt-3 max-h-72 overflow-y-auto rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead><tr className="bg-bg text-left text-[10px] uppercase tracking-wider text-muted"><th className="px-3 py-2">Name</th><th className="px-3 py-2">Username</th><th className="px-3 py-2">Password</th></tr></thead>
            <tbody className="tabular">
              {results.map((r, i) => (
                <tr key={i} className="border-t border-line/70">
                  <td className="px-3 py-2">{r.name}</td>
                  <td className="px-3 py-2 font-mono">{r.username}</td>
                  <td className={`px-3 py-2 font-mono ${r.error ? 'text-bad' : ''}`}>{r.error || r.password}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button onClick={copyAll} className="mt-3 flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-text hover:border-brand">{copied ? <Check size={15} className="text-good" /> : <Copy size={15} />} {copied ? 'Copied!' : 'Copy all'}</button>
        <p className="mt-2 text-xs text-muted">Give each teacher their username and password. They will be asked to set their own password the first time they log in.</p>
      </div>
    );
  }

  return (
    <div>
      <p className="text-sm text-text">Paste one teacher per line — <b>Full name, username</b> (the username is optional; one is generated from the name).</p>
      <textarea
        rows={8}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'Adebayo Ogunleye, a.ogunleye\nMaryam Sani\nChinedu Okoro, c.okoro'}
        className="mt-3 w-full rounded-xl border border-line bg-bg px-3 py-2.5 font-mono text-sm outline-none focus:border-brand"
      />
      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="text-xs text-muted">{text.split('\n').filter((l) => l.trim()).length} line{text.split('\n').filter((l) => l.trim()).length === 1 ? '' : 's'} ready</p>
        <button disabled={busy || !text.trim()} onClick={run} className="flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Creating…' : 'Create accounts'}</button>
      </div>
    </div>
  );
}
