import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../../lib/api';
import { PageHead, Card, Spinner, Alert, Empty } from './AdminLayout';
import { Search, UserPlus, Upload, ChevronLeft, ChevronRight, X, ImagePlus, KeyRound, Copy, Check } from 'lucide-react';

interface Cls { id: number; name: string; ord: number }
interface Arm { id: number; class_id: number; name: string }
interface Student {
  id: number; admission_no: string; full_name: string; class_id: number; class_name: string;
  arm_id: number; arm_name: string; gender?: string | null; status: string; has_photo: boolean; is_demo: boolean;
}

const PAGE = 25;

async function shrinkPhoto(file: File): Promise<string> {
  if (file.size > 12 * 1024 * 1024) throw new Error('That image is over 12 MB — choose a smaller one');
  const dataUrl: string = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(new Error('Could not read that file'));
    r.readAsDataURL(file);
  });
  const img: HTMLImageElement = await new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('That file is not a picture'));
    i.src = dataUrl;
  });
  // passport crop: square centre crop → 300px JPEG
  const side = Math.min(img.width, img.height);
  const canvas = document.createElement('canvas');
  canvas.width = 300; canvas.height = 360;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 300, 360);
  ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 300, 360);
  return canvas.toDataURL('image/jpeg', 0.82);
}

export default function Students() {
  const [classes, setClasses] = useState<Cls[]>([]);
  const [arms, setArms] = useState<Arm[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [rows, setRows] = useState<Student[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [classId, setClassId] = useState('');
  const [armId, setArmId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showLogins, setShowLogins] = useState(false);

  useEffect(() => {
    api('/structure/lookup').then((r) => { setClasses(r.classes); setArms(r.arms); setDepartments(r.departments || []); }).catch(() => {});
  }, []);

  const load = () => {
    setLoading(true); setError('');
    const qs = new URLSearchParams({ page: String(page), per: String(PAGE) });
    if (search) qs.set('search', search);
    if (classId) qs.set('class_id', classId);
    if (armId) qs.set('arm_id', armId);
    api(`/admin/students?${qs}`).then((r) => { setRows(r.students); setTotal(r.total); }).catch((e) => setError(e.message)).finally(() => setLoading(false));
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [page, classId, armId]);

  useEffect(() => { const t = setTimeout(() => { setPage(1); load(); }, 350); return () => clearTimeout(t); /* eslint-disable-next-line */ }, [search]);

  const armOptions = useMemo(() => arms.filter((a) => !classId || a.class_id === Number(classId)), [arms, classId]);
  const pages = Math.max(1, Math.ceil(total / PAGE));

  return (
    <>
      <PageHead
        title="Students"
        sub={`${total} registered student${total === 1 ? '' : 's'}`}
        right={
          <div className="flex gap-2">
            <button onClick={() => setShowImport(true)} className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-text hover:border-brand hover:text-brand">
              <Upload size={15} /> Import Excel
            </button>
            <button onClick={() => setShowLogins(true)} className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-text hover:border-brand hover:text-brand">
              <KeyRound size={15} /> Create logins
            </button>
            <button onClick={() => setShowForm(true)} className="flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-deep">
              <UserPlus size={15} /> Register student
            </button>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3">
          <Search size={15} className="text-muted" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or admission number…" className="w-full bg-transparent py-2.5 text-sm outline-none placeholder:text-muted/60" />
        </div>
        <select value={classId} onChange={(e) => { setClassId(e.target.value); setArmId(''); setPage(1); }} className="rounded-lg border border-line bg-surface px-3 py-2.5 text-sm outline-none">
          <option value="">All classes</option>
          {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {classId && armOptions.length > 1 && (
        <select value={armId} onChange={(e) => { setArmId(e.target.value); setPage(1); }} className="rounded-lg border border-line bg-surface px-3 py-2.5 text-sm outline-none">
          <option value="">All arms</option>
          {armOptions.map((a) => <option key={a.id} value={a.id}>Arm {a.name}</option>)}
        </select>
        )}
      </div>

      {error && <div className="mb-3"><Alert>{error}</Alert></div>}

      <Card>
        {loading && !rows.length ? <Spinner /> : rows.length === 0 ? (
          <Empty>
            No students found. <button onClick={() => setShowForm(true)} className="font-semibold text-brand hover:underline">Register the first one</button>.
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
                  <th className="px-4 py-2.5 font-bold">Student</th>
                  <th className="px-3 py-2.5 font-bold">Admission No</th>
                  <th className="px-3 py-2.5 font-bold">Class</th>
                  <th className="px-3 py-2.5 font-bold">Gender</th>
                  <th className="px-3 py-2.5 font-bold">Status</th>
                  <th className="px-2 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="border-b border-line/60 last:border-0 hover:bg-bg/50">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        {s.has_photo
                          ? <img src={`/api/admin/students/${s.id}/photo`} alt="" className="h-8 w-8 rounded-md border border-line object-cover" />
                          : <span className="flex h-8 w-8 items-center justify-center rounded-md bg-bg text-[10px] font-bold text-muted">{s.full_name.slice(0, 2).toUpperCase()}</span>}
                        <div>
                          <p className="font-semibold text-text">{s.full_name}</p>
                          {s.is_demo && <span className="text-[10px] font-semibold text-warn">SAMPLE</span>}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 tabular text-muted">{s.admission_no}</td>
                    <td className="px-3 py-2.5 text-muted">{s.class_name} {s.arm_name}</td>
                    <td className="px-3 py-2.5 capitalize text-muted">{s.gender || '—'}</td>
                    <td className="px-3 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${s.status === 'active' ? 'bg-good/10 text-good' : 'bg-bg text-muted'}`}>{s.status}</span>
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      <Link to={`/app/students/${s.id}`} className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-brand hover:border-brand">Open</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {total > PAGE && (
          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
            <span>Page {page} of {pages}</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 font-semibold disabled:opacity-40"><ChevronLeft size={14} /> Prev</button>
              <button disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 font-semibold disabled:opacity-40">Next <ChevronRight size={14} /></button>
            </div>
          </div>
        )}
      </Card>

      {showForm && <RegisterModal classes={classes} arms={arms} departments={departments} onClose={() => setShowForm(false)} onDone={() => { setShowForm(false); load(); }} />}
      {showLogins && <MakeLoginsModal classes={classes} onClose={() => setShowLogins(false)} />}
      {showImport && <ImportModal classes={classes} arms={arms} onClose={() => setShowImport(false)} onDone={() => { setShowImport(false); load(); }} />}
    </>
  );
}

function RegisterModal({ classes, arms, departments, onClose, onDone }: { classes: Cls[]; arms: Arm[]; departments: any[]; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({
    full_name: '', admission_no: '', dob: '', gender: '', class_id: '', arm_id: '', department_id: '',
    guardian_name: '', guardian_phone: '', guardian_email: '', address: '', status: 'active',
  });
  const [photo, setPhoto] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const armOptions = arms.filter((a) => Number(form.class_id) === a.class_id);

  const pickPhoto = async (f: File | undefined) => {
    if (!f) return;
    try { setPhoto(await shrinkPhoto(f)); setErr(''); } catch (e: any) { setErr(e.message); }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (!form.full_name.trim()) return setErr('Full name is required');
    if (!form.class_id || !form.arm_id) return setErr('Choose a class and arm');
    setBusy(true);
    try {
      await api('/admin/students', { body: { ...form, class_id: Number(form.class_id), arm_id: Number(form.arm_id), department_id: form.department_id ? Number(form.department_id) : null, photo: photo || undefined } });
      onDone();
    } catch (er) { setErr(er instanceof ApiError ? er.message : 'Could not register'); } finally { setBusy(false); }
  };

  return (
    <Modal title="Register a student" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {err && <Alert>{err}</Alert>}
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => fileRef.current?.click()} className="relative flex h-28 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-dashed border-line bg-bg text-muted hover:border-brand">
            {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : <span className="flex flex-col items-center gap-1 text-[10px] font-semibold"><ImagePlus size={18} /> Photo</span>}
          </button>
          <div>
            <p className="text-sm font-semibold text-text">Passport photograph</p>
            <p className="text-xs text-muted">JPG or PNG. Cropped automatically — optional, can be added later.</p>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => pickPhoto(e.target.files?.[0])} />
          </div>
        </div>

        <Field label="Full name *"><input required value={form.full_name} onChange={(e) => set('full_name', e.target.value)} className={INPUT} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Admission number"><input value={form.admission_no} onChange={(e) => set('admission_no', e.target.value.toUpperCase())} placeholder="Auto if blank" className={INPUT} /></Field>
          <Field label="Date of birth"><input type="date" value={form.dob} onChange={(e) => set('dob', e.target.value)} className={INPUT} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Gender">
            <select value={form.gender} onChange={(e) => set('gender', e.target.value)} className={INPUT}>
              <option value="">Select…</option><option value="male">Male</option><option value="female">Female</option>
            </select>
          </Field>
          <Field label="Department (SS)">
            <select value={form.department_id} onChange={(e) => set('department_id', e.target.value)} className={INPUT}>
              <option value="">None (JSS / primary)</option>
              {departments.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label="Status">
            <select value={form.status} onChange={(e) => set('status', e.target.value)} className={INPUT}>
              <option value="active">Active</option><option value="graduated">Graduated</option><option value="withdrawn">Withdrawn</option>
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Class *">
            <select required value={form.class_id} onChange={(e) => { const v = e.target.value; set('class_id', v); const opts = arms.filter((a) => a.class_id === Number(v)); set('arm_id', opts.length === 1 ? String(opts[0].id) : ''); }} className={INPUT}>
              <option value="">Select…</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          {armOptions.length !== 1 && (
          <Field label="Arm *">
            <select required value={form.arm_id} onChange={(e) => set('arm_id', e.target.value)} className={INPUT} disabled={!form.class_id}>
              <option value="">Select…</option>
              {armOptions.map((a) => <option key={a.id} value={a.id}>Arm {a.name}</option>)}
            </select>
          </Field>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Guardian name"><input value={form.guardian_name} onChange={(e) => set('guardian_name', e.target.value)} className={INPUT} /></Field>
          <Field label="Guardian phone"><input value={form.guardian_phone} onChange={(e) => set('guardian_phone', e.target.value)} className={INPUT} /></Field>
        </div>
        <Field label="Guardian email"><input type="email" value={form.guardian_email} onChange={(e) => set('guardian_email', e.target.value)} className={INPUT} /></Field>
        <Field label="Address"><input value={form.address} onChange={(e) => set('address', e.target.value)} className={INPUT} /></Field>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-text">Cancel</button>
          <button disabled={busy} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-deep disabled:opacity-60">{busy ? 'Saving…' : 'Register student'}</button>
        </div>
      </form>
    </Modal>
  );
}

function ImportModal({ classes, arms, onClose, onDone }: { classes: Cls[]; arms: Arm[]; onClose: () => void; onDone: () => void }) {
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [report, setReport] = useState<{ inserted: number; errors: { line: number; error: string }[] } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const readFile = async (f: File | undefined) => {
    if (!f) return;
    setErr(''); setReport(null);
    try {
      const XLSX = await import('xlsx');
      const buf = await f.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json<Record<string, string>>(ws, { defval: '' });
      const norm = json.map((r) => {
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(r)) out[k.trim().toLowerCase().replace(/\s+/g, '_')] = String(v).trim();
        return out;
      });
      if (!norm.length) return setErr('The sheet is empty');
      setRows(norm);
    } catch {
      setErr('Could not read that file. Use the template (.xlsx).');
    }
  };

  const downloadTemplate = async () => {
    const XLSX = await import('xlsx');
    const data = [{
      full_name: 'Chidera Okonkwo', admission_no: '', dob: '2015-04-12', gender: 'female',
      class: 'Basic 4', arm: 'A', guardian_name: 'Mr Okonkwo', guardian_phone: '0803 000 0000',
    }];
    const ws = XLSX.utils.json_to_sheet(data);
    ws['!cols'] = [{ wch: 24 }, { wch: 16 }, { wch: 12 }, { wch: 8 }, { wch: 10 }, { wch: 6 }, { wch: 20 }, { wch: 16 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Students');
    const notes = XLSX.utils.aoa_to_sheet([
      ['Column', 'Meaning'], ['full_name', 'Required'], ['admission_no', 'Leave blank to generate automatically'],
      ['dob', 'YYYY-MM-DD'], ['gender', 'male or female'], ['class', 'Exact class name, e.g. Basic 4, JSS 2, SS 1'],
      ['arm', 'Arm letter, A/B/C — defaults to A'], ['guardian_name', 'Optional'], ['guardian_phone', 'Optional'],
    ]);
    XLSX.utils.book_append_sheet(wb, notes, 'Instructions');
    XLSX.writeFile(wb, 'student-import-template.xlsx');
  };

  const submit = async () => {
    if (!rows.length) return;
    setBusy(true); setErr('');
    try {
      const r = await api('/admin/students/import', { body: { rows } });
      setReport({ inserted: r.inserted, errors: r.errors });
      if (r.inserted > 0) setTimeout(onDone, 1500);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal title="Import students from Excel" onClose={onClose}>
      {err && <Alert>{err}</Alert>}
      <div className="mt-3 rounded-xl border border-dashed border-line bg-bg p-4 text-sm">
        <p className="font-semibold text-text">1. Prepare your spreadsheet</p>
        <p className="mt-1 text-xs text-muted">Columns: <code className="rounded bg-surface px-1">full_name, admission_no, dob, gender, class, arm, guardian_name, guardian_phone</code>. Class names must match exactly (Basic 1–6, JSS 1–3, SS 1–3).</p>
        <button onClick={downloadTemplate} className="mt-2 text-xs font-semibold text-brand hover:underline">Download the template →</button>
      </div>
      <div className="mt-3 rounded-xl border border-dashed border-line bg-bg p-4 text-sm">
        <p className="font-semibold text-text">2. Upload the filled sheet</p>
        <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => readFile(e.target.files?.[0])} className="mt-2 block w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-brand file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" />
        {rows.length > 0 && <p className="mt-2 text-xs font-semibold text-good">{rows.length} row{rows.length === 1 ? '' : 's'} read and ready to import.</p>}
      </div>
      {report && (
        <div className="mt-3">
          <Alert kind={report.errors.length ? 'info' : 'success'}>
            Imported {report.inserted} student{report.inserted === 1 ? '' : 's'}.
            {report.errors.length > 0 && ` ${report.errors.length} row(s) skipped:`}
            {report.errors.slice(0, 5).map((e) => <div key={e.line} className="mt-0.5 text-xs">Line {e.line}: {e.error}</div>)}
          </Alert>
        </div>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-text">Close</button>
        <button onClick={submit} disabled={busy || !rows.length} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-deep disabled:opacity-50">
          {busy ? 'Importing…' : `Import ${rows.length || ''} student${rows.length === 1 ? '' : 's'}`}
        </button>
      </div>
    </Modal>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-text">{title}</h2>
          <button onClick={onClose} className="rounded p-1 text-muted hover:bg-bg" aria-label="Close"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const INPUT = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-text outline-none focus:ring-2 focus:ring-brand/30';
export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-muted">{label}</span>
      {children}
    </label>
  );
}

interface LoginRow { student_id: number; full_name: string; username: string; password: string; }

/** Give students their own username + password (bulk). Passwords are shown
 *  once here so they can be copied out and handed to the students. */
function MakeLoginsModal({ classes, onClose }: { classes: Cls[]; onClose: () => void }) {
  const [scope, setScope] = useState('');
  const [rows, setRows] = useState<LoginRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);

  const create = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api<{ created: LoginRow[] }>('/admin/students/make-logins', {
        method: 'POST',
        body: scope ? { class_id: Number(scope) } : {},
      });
      setRows(r.created);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Could not create the logins');
    } finally {
      setBusy(false);
    }
  };

  const copyAll = async () => {
    if (!rows) return;
    const body = rows.map((r) => `${r.full_name}\t${r.username}\t${r.password}`).join('\n');
    try { await navigator.clipboard.writeText(`Name\tUsername\tPassword\n${body}`); setCopied(true); } catch { /* clipboard unavailable */ }
  };

  return (
    <Modal title="Create student logins" onClose={onClose}>
      {!rows ? (
        <div className="space-y-3">
          <Alert kind="info">
            Each student gets a username (= their admission number) and a one-time password.
            They sign in, change the password, and see their own report card. Students who
            already have a login are skipped.
          </Alert>
          <Field label="Which students?">
            <select value={scope} onChange={(e) => setScope(e.target.value)} className={INPUT}>
              <option value="">Everyone without a login (all classes)</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name} only</option>)}
            </select>
          </Field>
          {err && <Alert kind="error">{err}</Alert>}
          <div className="flex justify-end gap-2">
            <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
            <button disabled={busy} onClick={create} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
              {busy ? 'Creating…' : 'Create logins'}
            </button>
          </div>
        </div>
      ) : rows.length === 0 ? (
        <div className="space-y-3">
          <Alert kind="info">Everyone in this selection already has a login. Nothing to do.</Alert>
          <div className="flex justify-end">
            <button onClick={onClose} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">Done</button>
          </div>
        </div>
      ) : (
        <div>
          <Alert kind="info">
            <b>{rows.length}</b> login{rows.length === 1 ? '' : 's'} created. Copy these passwords now —
            each student is asked to change their password at first sign-in.
          </Alert>
          <div className="mt-3 max-h-[320px] overflow-auto rounded-xl border border-line">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-bg text-left text-[11px] uppercase tracking-wider text-muted">
                  <th className="px-3 py-2 font-bold">Name</th>
                  <th className="px-3 py-2 font-bold">Username</th>
                  <th className="px-3 py-2 font-bold">Password</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {rows.map((r) => (
                  <tr key={r.student_id} className="border-b border-line/60 last:border-0">
                    <td className="px-3 py-2 font-semibold text-text">{r.full_name}</td>
                    <td className="px-3 py-2 text-muted">{r.username}</td>
                    <td className="px-3 py-2 font-mono text-text">{r.password}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex items-center justify-between">
            <button onClick={copyAll} className="flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-text hover:border-brand">
              {copied ? <Check size={15} className="text-good" /> : <Copy size={15} />} {copied ? 'Copied!' : 'Copy all'}
            </button>
            <button onClick={onClose} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">Done</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
