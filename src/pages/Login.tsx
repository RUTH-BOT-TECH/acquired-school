import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../App';
import { Lock, UserRound, ArrowLeft, AlertCircle, Eye, EyeOff } from 'lucide-react';

export default function Login() {
  const nav = useNavigate();
  const { refresh } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) { setError('Enter your username and password'); return; }
    setBusy(true);
    try {
      await api('/auth/login', { body: { username: username.trim(), password } });
      await refresh();
      nav('/app', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <div className="bg-brand-deep">
        <div className="mx-auto flex max-w-6xl items-center px-4 py-2.5 sm:px-6">
          <Link to="/" className="flex items-center gap-1.5 text-xs font-semibold text-white/90 hover:text-white">
            <ArrowLeft size={14} /> Back to homepage
          </Link>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <div className="flex flex-col items-center text-center">
            <img src="/img/logo.png" alt="School crest" className="h-20 w-20 rounded-full ring-1 ring-line" />
            <h1 className="mt-4 text-xl font-extrabold tracking-wide text-brand-ink">ACQUIRED EDUCATIONAL CONSULT</h1>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">Staff Portal</p>
          </div>

          <form onSubmit={submit} className="mt-7 rounded-2xl border border-line bg-surface p-6 shadow-sm">
            <h2 className="text-lg font-bold text-text">Staff Login</h2>
            <p className="mt-1 text-xs text-muted">Administrators, the Principal and Teachers sign in here.</p>

            {error && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm text-bad">
                <AlertCircle size={16} className="mt-0.5 shrink-0" /> {error}
              </div>
            )}

            <label className="mt-5 block text-xs font-bold uppercase tracking-wider text-muted">Username</label>
            <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-line bg-surface px-3 focus-within:ring-2 focus-within:ring-brand/30">
              <UserRound size={17} className="text-muted" />
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                placeholder="e.g. principal"
                className="w-full bg-transparent py-2.5 text-sm text-text outline-none placeholder:text-muted/60"
              />
            </div>

            <label className="mt-4 block text-xs font-bold uppercase tracking-wider text-muted">Password</label>
            <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-line bg-surface px-3 focus-within:ring-2 focus-within:ring-brand/30">
              <Lock size={17} className="text-muted" />
              <input
                type={show ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="Your password"
                className="w-full bg-transparent py-2.5 text-sm text-text outline-none placeholder:text-muted/60"
              />
              <button type="button" onClick={() => setShow((s) => !s)} className="text-muted hover:text-text" aria-label="Show password">
                {show ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="mt-6 w-full rounded-xl bg-brand py-3 text-sm font-bold text-white transition hover:bg-brand-deep disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
            <p className="mt-4 text-center text-xs text-muted">
              Parent or student? <Link to="/check" className="font-semibold text-brand hover:underline">Check a result instead</Link>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
