import { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { PageHead, Card, Spinner, Alert } from './AdminLayout';
import { Field, INPUT } from './Students';
import { Save, KeyRound } from 'lucide-react';
import { useAuth } from '../../App';

/**
 * School settings (name, motto, contact) + assessment maxima (CA1 / CA2 / Exam).
 * The public landing page, report-card header and PDF all read the `school`
 * object from here via /api/public/school.
 */
export default function Settings() {
  const { me } = useAuth();
  const isSuper = me?.role === 'super_admin';
  const [school, setSchool] = useState<any>({ name: '', motto: '', address: '', phone: '', email: '' });
  const [assessment, setAssessment] = useState({ ca1: 10, ca2: 30, exam: 60 });
  const [pwd, setPwd] = useState({ current_password: '', new_password: '', confirm: '' });
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [pbusy, setPbusy] = useState(false);

  useEffect(() => {
    if (!isSuper) { setLoading(false); return; }
    api('/structure/settings')
      .then((r) => {
        if (r.settings.school) setSchool((s: any) => ({ ...s, ...r.settings.school }));
        if (r.settings.assessment) setAssessment(r.settings.assessment);
      })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  }, [isSuper]);

  const saveSchool = async () => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      await api('/structure/settings', { method: 'PUT', body: { school } });
      setMsg('School details saved — they appear on the report card and landing page.');
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not save'); } finally { setBusy(false); }
  };

  const saveAssessment = async () => {
    setErr(''); setMsg(''); setBusy(true);
    const a = { ca1: Number(assessment.ca1), ca2: Number(assessment.ca2), exam: Number(assessment.exam) };
    try {
      await api('/structure/settings', { method: 'PUT', body: { assessment: a } });
      setMsg(`Assessment maxima saved: CA1 ${a.ca1} · CA2 ${a.ca2} · Exam ${a.exam} (total ${a.ca1 + a.ca2 + a.exam}).`);
      setAssessment(a);
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not save'); } finally { setBusy(false); }
  };

  const changePassword = async () => {
    setErr(''); setMsg('');
    if (pwd.new_password.length < 8) { setErr('New password must be at least 8 characters'); return; }
    if (pwd.new_password !== pwd.confirm) { setErr('The two new passwords do not match'); return; }
    setPbusy(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: { current_password: pwd.current_password, new_password: pwd.new_password } });
      setPwd({ current_password: '', new_password: '', confirm: '' });
      setMsg('Password changed.');
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not change the password'); } finally { setPbusy(false); }
  };

  if (loading) return <Spinner />;
  const total = Number(assessment.ca1) + Number(assessment.ca2) + Number(assessment.exam);

  return (
    <>
      <PageHead title={isSuper ? 'Settings' : 'Account'} sub={isSuper ? 'School details on the report card, the assessment breakdown, and your own password' : 'Change your account password'} />
      {msg && <div className="mb-3"><Alert kind="success">{msg}</Alert></div>}
      {err && <div className="mb-3"><Alert>{err}</Alert></div>}

      <div className={`grid gap-4 ${isSuper ? 'lg:grid-cols-2' : ''}`}>
        {isSuper && (<Card className="p-4">
          <h2 className="text-sm font-bold text-text">School details</h2>
          <p className="mt-0.5 text-xs text-muted">Printed on every report card, the PDF and the public landing page.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field label="School name"><input className={INPUT} value={school.name || ''} onChange={(e) => setSchool({ ...school, name: e.target.value })} /></Field></div>
            <div className="sm:col-span-2"><Field label="Motto"><input className={INPUT} value={school.motto || ''} onChange={(e) => setSchool({ ...school, motto: e.target.value })} /></Field></div>
            <div className="sm:col-span-2"><Field label="Address"><input className={INPUT} value={school.address || ''} onChange={(e) => setSchool({ ...school, address: e.target.value })} /></Field></div>
            <Field label="Phone"><input className={INPUT} value={school.phone || ''} onChange={(e) => setSchool({ ...school, phone: e.target.value })} /></Field>
            <Field label="Email"><input className={INPUT} value={school.email || ''} onChange={(e) => setSchool({ ...school, email: e.target.value })} /></Field>
          </div>
          <button disabled={busy} onClick={saveSchool} className="mt-4 flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-deep disabled:opacity-60"><Save size={15} /> {busy ? 'Saving…' : 'Save school details'}</button>
        </Card>)}

        <div className="space-y-4">
          <Card className="p-4">
            <h2 className="text-sm font-bold text-text">My profile</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Full name"><p className="pt-2 text-sm font-semibold text-text">{me?.full_name || '—'}</p></Field>
              <Field label="Username"><p className="pt-2 text-sm font-semibold text-text">@{me?.username || '—'}</p></Field>
              <Field label="Role"><p className="pt-2 text-sm font-semibold text-text">{me?.role === 'super_admin' ? 'Super Administrator' : me?.role === 'principal' ? 'Principal' : 'Teacher'}</p></Field>
              <Field label="Staff number"><p className="pt-2 text-sm font-semibold text-text">{(me as any)?.staff_no || '—'}</p></Field>
            </div>
          </Card>
          {isSuper && (<Card className="p-4">
            <h2 className="text-sm font-bold text-text">Assessment breakdown</h2>
            <p className="mt-0.5 text-xs text-muted">The maximum marks for each component. Teachers are validated against these; a total of 100 is the usual choice.</p>
            <div className="mt-3 grid grid-cols-3 gap-3">
              <Field label="First CA"><input type="number" min={0} className={INPUT} value={assessment.ca1} onChange={(e) => setAssessment({ ...assessment, ca1: Number(e.target.value) })} /></Field>
              <Field label="Second CA"><input type="number" min={0} className={INPUT} value={assessment.ca2} onChange={(e) => setAssessment({ ...assessment, ca2: Number(e.target.value) })} /></Field>
              <Field label="Exam"><input type="number" min={0} className={INPUT} value={assessment.exam} onChange={(e) => setAssessment({ ...assessment, exam: Number(e.target.value) })} /></Field>
            </div>
            <p className={`mt-2 text-xs font-semibold ${total === 100 ? 'text-good' : 'text-warn'}`}>Total: {total} / 100{total !== 100 ? ' — schools usually want this to add to 100' : ''}</p>
            <button disabled={busy} onClick={saveAssessment} className="mt-3 flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-deep disabled:opacity-60"><Save size={15} /> {busy ? 'Saving…' : 'Save breakdown'}</button>
          </Card>)}

          <Card className="p-4">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-text"><KeyRound size={15} /> Change my password</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Field label="Current password"><input type="password" className={INPUT} value={pwd.current_password} onChange={(e) => setPwd({ ...pwd, current_password: e.target.value })} autoComplete="current-password" /></Field>
              <Field label="New password"><input type="password" className={INPUT} value={pwd.new_password} onChange={(e) => setPwd({ ...pwd, new_password: e.target.value })} autoComplete="new-password" /></Field>
              <Field label="Confirm new"><input type="password" className={INPUT} value={pwd.confirm} onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })} autoComplete="new-password" /></Field>
            </div>
            <button disabled={pbusy} onClick={changePassword} className="mt-3 rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-text hover:border-brand disabled:opacity-60">{pbusy ? 'Saving…' : 'Change password'}</button>
          </Card>
        </div>
      </div>
    </>
  );
}
