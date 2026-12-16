import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError, fmtDate } from '../../lib/api';
import { PageHead, Card, Spinner, Alert } from './AdminLayout';
import { Modal, Field, INPUT } from './Students';
import { ArrowLeft, ImagePlus, KeyRound, Trash2, Pencil } from 'lucide-react';

interface Student {
  id: number; admission_no: string; full_name: string; dob?: string; gender?: string;
  class_id: number; class_name: string; arm_id: number; arm_name: string;
  department_id?: number | null;
  guardian_name?: string; guardian_phone?: string; guardian_email?: string; address?: string;
  status: string; has_photo: boolean; is_demo: boolean; created_at: string;
}

async function toPhoto(file: File): Promise<string> {
  if (file.size > 12 * 1024 * 1024) throw new Error('That image is over 12 MB — choose a smaller one');
  const url: string = await new Promise((res, rej) => {
    const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error('Could not read that file')); r.readAsDataURL(file);
  });
  const img: HTMLImageElement = await new Promise((res, rej) => {
    const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That file is not a picture')); i.src = url;
  });
  const side = Math.min(img.width, img.height);
  const c = document.createElement('canvas'); c.width = 300; c.height = 360;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 300, 360);
  ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 300, 360);
  return c.toDataURL('image/jpeg', 0.82);
}

export default function StudentProfile() {
  const { id } = useParams();
  const [st, setSt] = useState<Student | null>(null);
  const [classes, setClasses] = useState<{ id: number; name: string }[]>([]);
  const [arms, setArms] = useState<{ id: number; class_id: number; name: string }[]>([]);
  const [departments, setDepartments] = useState<{ id: number; name: string }[]>([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [editing, setEditing] = useState(false);
  const [issued, setIssued] = useState<{ username: string; password: string } | null>(null);
  const resetLogin = async () => {
    if (!st) return;
    if (!confirm('Issue a new one-time password for this student? The old password stops working immediately.')) return;
    try {
      const r = await api<{ username: string; password: string }>(`/admin/students/${st.id}/reset-login`, { method: 'POST' });
      setIssued(r);
      setMsg('New one-time password issued — give it to the student now.');
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Could not reset the login');
    }
  };
  const [photoBust, setPhotoBust] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = () => api(`/admin/students/${id}`).then((r) => setSt(r.student)).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
    api('/structure/lookup').then((r) => { setClasses(r.classes); setArms(r.arms); setDepartments(r.departments || []); });
  }, [id]);

  const uploadPhoto = async (f: File | undefined) => {
    if (!f) return; setErr(''); setMsg('');
    try {
      const photo = await toPhoto(f);
      await api(`/admin/students/${id}`, { method: 'PUT', body: { photo } });
      setMsg('Photograph updated');
      setPhotoBust((b) => b + 1);
      load();
    } catch (e: any) { setErr(e.message); }
  };

  const removePhoto = async () => {
    setErr('');
    await api(`/admin/students/${id}`, { method: 'PUT', body: { photo: null } });
    setMsg('Photograph removed'); setPhotoBust((b) => b + 1); load();
  };

  if (err && !st) return <Alert>{err}</Alert>;
  if (!st) return <Spinner />;

  return (
    <>
      <Link to="/app/students" className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"><ArrowLeft size={15} /> All students</Link>
      <PageHead title={st.full_name} sub={`${st.admission_no} · ${st.class_name} ${st.arm_name}`} right={
        <button onClick={() => setEditing(true)} className="flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-deep"><Pencil size={14} /> Edit record</button>
      } />

      {msg && <div className="mb-3"><Alert kind="success">{msg}</Alert></div>}
      {err && <div className="mb-3"><Alert>{err}</Alert></div>}

      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <Card className="p-5">
          <div className="mx-auto w-40">
            {st.has_photo ? (
              <img src={`/api/admin/students/${st.id}/photo?b=${photoBust}`} alt="" className="aspect-[5/6] w-full rounded-xl border border-line object-cover" />
            ) : (
              <div className="flex aspect-[5/6] w-full items-center justify-center rounded-xl border border-dashed border-line bg-bg text-xs font-semibold text-muted">No photograph</div>
            )}
          </div>
          <div className="mt-3 flex justify-center gap-2">
            <button onClick={() => fileRef.current?.click()} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-brand hover:border-brand"><ImagePlus size={14} /> {st.has_photo ? 'Change' : 'Upload'} photo</button>
            {st.has_photo && <button onClick={removePhoto} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-bad hover:border-bad"><Trash2 size={14} /> Remove</button>}
            <input ref={fileRef} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => uploadPhoto(e.target.files?.[0])} />
          </div>
          <p className="mt-2 text-center text-[11px] text-muted">Passport photograph · JPG or PNG · stored privately</p>
          {st.is_demo && <p className="mt-2 rounded-lg bg-warn/10 py-1 text-center text-[11px] font-semibold text-warn">SAMPLE RECORD — not a real student</p>}
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-bold text-text">Student login</h2>
          <p className="mt-2 text-xs text-muted">Username = admission number. The one-time password shows once — if it was lost or not copied, issue a new one here. The old password stops working immediately.</p>
          <button onClick={resetLogin} className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-brand hover:border-brand">
            <KeyRound size={14} /> {issued ? 'Issue another password' : 'Issue / reset password'}
          </button>
          {issued && (
            <div className="mt-3 rounded-lg border border-brand/40 bg-brand/5 p-3 text-xs">
              <p className="font-bold text-text">Give this to the student now — shown once:</p>
              <p className="mt-1.5 font-mono text-text">Username: <b>{issued.username}</b></p>
              <p className="font-mono text-text">Password: <b>{issued.password}</b></p>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-bold text-text">Student details</h2>
          <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {[
              ['Admission number', st.admission_no], ['Class', arms.filter((a) => a.class_id === st.class_id).length > 1 ? `${st.class_name} · Arm ${st.arm_name}` : st.class_name],
              ['Department', st.department_id ? (departments.find((d) => d.id === st.department_id)?.name || '—') : '—'],
              ['Date of birth', st.dob ? fmtDate(st.dob) : '—'], ['Gender', st.gender ? st.gender[0].toUpperCase() + st.gender.slice(1) : '—'],
              ['Guardian', st.guardian_name || '—'], ['Guardian phone', st.guardian_phone || '—'],
              ['Guardian email', st.guardian_email || '—'], ['Address', st.address || '—'],
              ['Status', st.status[0].toUpperCase() + st.status.slice(1)], ['Registered', fmtDate(st.created_at)],
            ].map(([k, v]) => (
              <div key={k as string} className="border-b border-line/50 pb-2">
                <dt className="text-[11px] font-bold uppercase tracking-wider text-muted">{k}</dt>
                <dd className="mt-0.5 text-text">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      {editing && (
        <Modal title="Edit student record" onClose={() => setEditing(false)}>
          <EditForm st={st} classes={classes} arms={arms} departments={departments} onClose={() => setEditing(false)} onDone={() => { setEditing(false); setMsg('Record saved'); load(); }} />
        </Modal>
      )}
    </>
  );
}

function EditForm({ st, classes, arms, departments, onClose, onDone }: {
  st: Student; classes: { id: number; name: string }[]; arms: { id: number; class_id: number; name: string }[]; departments: { id: number; name: string }[]; onClose: () => void; onDone: () => void;
}) {
  const [f, setF] = useState({
    full_name: st.full_name, admission_no: st.admission_no, dob: st.dob?.slice(0, 10) || '', gender: st.gender || '',
    class_id: String(st.class_id), arm_id: String(st.arm_id), department_id: st.department_id ? String(st.department_id) : '',
    guardian_name: st.guardian_name || '', guardian_phone: st.guardian_phone || '',
    guardian_email: st.guardian_email || '', address: st.address || '', status: st.status,
  });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  const armOptions = arms.filter((a) => a.class_id === Number(f.class_id));

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      await api(`/admin/students/${st.id}`, { method: 'PUT', body: { ...f, class_id: Number(f.class_id), arm_id: Number(f.arm_id), department_id: f.department_id ? Number(f.department_id) : null } });
      onDone();
    } catch (er) { setErr(er instanceof ApiError ? er.message : 'Could not save'); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={save} className="space-y-3">
      {err && <Alert>{err}</Alert>}
      <Field label="Full name"><input value={f.full_name} onChange={(e) => set('full_name', e.target.value)} className={INPUT} /></Field>
      <Field label="Admission number"><input value={f.admission_no} onChange={(e) => set('admission_no', e.target.value.toUpperCase())} className={INPUT} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date of birth"><input type="date" value={f.dob} onChange={(e) => set('dob', e.target.value)} className={INPUT} /></Field>
        <Field label="Gender"><select value={f.gender} onChange={(e) => set('gender', e.target.value)} className={INPUT}><option value="">Select…</option><option value="male">Male</option><option value="female">Female</option></select></Field>
      </div>
      <Field label="Department (SS)">
        <select value={f.department_id} onChange={(e) => set('department_id', e.target.value)} className={INPUT}>
          <option value="">None (JSS / primary)</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Class"><select value={f.class_id} onChange={(e) => { const v = e.target.value; set('class_id', v); const opts = arms.filter((a) => a.class_id === Number(v)); set('arm_id', opts.length === 1 ? String(opts[0].id) : ''); }} className={INPUT}>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        {armOptions.length !== 1 && <Field label="Arm"><select value={f.arm_id} onChange={(e) => set('arm_id', e.target.value)} className={INPUT}>{armOptions.map((a) => <option key={a.id} value={a.id}>Arm {a.name}</option>)}</select></Field>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Guardian name"><input value={f.guardian_name} onChange={(e) => set('guardian_name', e.target.value)} className={INPUT} /></Field>
        <Field label="Guardian phone"><input value={f.guardian_phone} onChange={(e) => set('guardian_phone', e.target.value)} className={INPUT} /></Field>
      </div>
      <Field label="Guardian email"><input value={f.guardian_email} onChange={(e) => set('guardian_email', e.target.value)} className={INPUT} /></Field>
      <Field label="Address"><input value={f.address} onChange={(e) => set('address', e.target.value)} className={INPUT} /></Field>
      <Field label="Status"><select value={f.status} onChange={(e) => set('status', e.target.value)} className={INPUT}><option value="active">Active</option><option value="graduated">Graduated</option><option value="withdrawn">Withdrawn</option></select></Field>
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
        <button disabled={busy} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy ? 'Saving…' : 'Save changes'}</button>
      </div>
    </form>
  );
}
