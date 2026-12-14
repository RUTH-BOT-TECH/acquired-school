import { useState } from 'react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../App';
import { Alert } from './admin/AdminLayout';
import { Field, INPUT } from './admin/Students';
import { KeyRound, LogOut } from 'lucide-react';

/**
 * Shown to any signed-in account flagged `must_change_password` (principal,
 * teachers created by the admin, or after an admin password reset). They
 * cannot reach any other screen until they have set their own password.
 */
export default function ForcePassword() {
  const { me, refresh, logout } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (next.length < 8) return setErr('New password must be at least 8 characters');
    if (next !== confirm) return setErr('The two new passwords do not match');
    setBusy(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: { current_password: current, new_password: next } });
      await refresh();
    } catch (er) { setErr(er instanceof ApiError ? er.message : 'Could not change the password'); } finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg p-4">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-sm">
        <img src="/img/logo.png" alt="" className="mx-auto h-14 w-14 rounded-full" />
        <h1 className="mt-3 text-center text-lg font-extrabold text-text">Set your own password</h1>
        <p className="mt-1 text-center text-xs text-muted">
          Welcome, {me?.full_name}. Your account was created with a temporary password{me?.role === 'teacher' || me?.role === 'principal' ? '' : ''} — please choose a new one to continue.
        </p>
        <form onSubmit={submit} className="mt-5 space-y-3">
          {err && <Alert>{err}</Alert>}
          <Field label="Temporary password"><input type="password" className={INPUT} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required /></Field>
          <Field label="New password (min 8 characters)"><input type="password" className={INPUT} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required /></Field>
          <Field label="Confirm new password"><input type="password" className={INPUT} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required /></Field>
          <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand py-2.5 text-sm font-semibold text-white hover:bg-brand-deep disabled:opacity-60">
            <KeyRound size={15} /> {busy ? 'Saving…' : 'Save new password and continue'}
          </button>
          <button type="button" onClick={logout} className="flex w-full items-center justify-center gap-2 rounded-lg border border-line py-2 text-xs font-semibold text-muted hover:border-brand">
            <LogOut size={13} /> Sign out instead
          </button>
        </form>
      </div>
    </div>
  );
}
