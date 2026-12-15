import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../App';
import {
  LayoutDashboard, Users, GraduationCap, BookOpen, CalendarDays, ClipboardCheck, KeyRound,
  SlidersHorizontal, BarChart3, FileSpreadsheet, LogOut, Menu, X, ClipboardList, UserCheck, HeartHandshake, Landmark,
} from 'lucide-react';

interface Item { to: string; label: string; icon: typeof LayoutDashboard; end?: boolean; roles?: string[]; }

const ADMIN_ITEMS: Item[] = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/students', label: 'Students', icon: Users },
  { to: '/app/teachers', label: 'Teachers', icon: GraduationCap },
  { to: '/app/structure', label: 'Classes & Subjects', icon: BookOpen, roles: ['super_admin', 'principal'] },
  { to: '/app/sessions', label: 'Sessions & Terms', icon: CalendarDays, roles: ['super_admin'] },
  { to: '/app/results', label: 'Results & Approval', icon: ClipboardCheck },
  { to: '/app/broadsheet', label: 'Broadsheet', icon: FileSpreadsheet },
  { to: '/app/pins', label: 'Result PINs', icon: KeyRound, roles: ['super_admin'] },
  { to: '/app/grading', label: 'Grading', icon: SlidersHorizontal },
  { to: '/app/analytics', label: 'Analytics', icon: BarChart3, roles: ['super_admin', 'principal'] },
  { to: '/app/settings', label: 'Settings', icon: Landmark, roles: ['super_admin'] },
  { to: '/app/settings', label: 'Account', icon: KeyRound, roles: ['principal'] },
];

const TEACHER_ITEMS: Item[] = [
  { to: '/app', label: 'My Classes', icon: LayoutDashboard, end: true },
  { to: '/app/scores', label: 'Score Entry', icon: ClipboardList },
  { to: '/app/attendance', label: 'Attendance', icon: UserCheck },
  { to: '/app/behaviour', label: 'Behaviour Ratings', icon: HeartHandshake },
  { to: '/app/comments', label: 'Class Comments', icon: ClipboardCheck },
  { to: '/app/broadsheet', label: 'Broadsheet', icon: FileSpreadsheet },
  { to: '/app/settings', label: 'Account', icon: Landmark },
];

export default function AdminLayout({ children, teacherMode = false }: { children: ReactNode; teacherMode?: boolean }) {
  const { me, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);

  const items = (teacherMode ? TEACHER_ITEMS : ADMIN_ITEMS).filter(
    (i) => !i.roles || (me && i.roles.includes(me.role))
  );
  const roleLabel = me?.role === 'super_admin' ? 'Super Administrator' : me?.role === 'principal' ? 'Principal' : 'Teacher';

  const doLogout = async () => { await logout(); nav('/login', { replace: true }); };

  return (
    <div className="min-h-screen bg-bg lg:flex">
      {/* sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 transform bg-brand-ink text-white transition-transform lg:static lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center gap-2.5 border-b border-white/10 px-4 py-4">
          <img src="/img/logo.png" alt="" className="h-10 w-10 rounded-full" />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-[11px] font-extrabold tracking-wide">ACQUIRED</p>
            <p className="truncate text-[9px] font-semibold uppercase tracking-[0.16em] text-white/60">Educational Consult</p>
          </div>
          <button onClick={() => setOpen(false)} className="ml-auto rounded p-1 text-white/70 hover:bg-white/10 lg:hidden" aria-label="Close menu"><X size={18} /></button>
        </div>

        <nav className="mt-3 space-y-0.5 px-2.5 pb-4">
          {items.map((it) => (
            <NavLink
              key={it.to}
              to={it.to}
              end={it.end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13px] font-semibold transition ${
                  isActive ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <it.icon size={17} /> {it.label}
            </NavLink>
          ))}
        </nav>

        <div className="absolute inset-x-0 bottom-0 border-t border-white/10 p-3">
          <div className="mb-2 flex items-center gap-2.5 px-1">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-xs font-bold">{me?.full_name?.slice(0, 1).toUpperCase()}</span>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold">{me?.full_name}</p>
              <p className="truncate text-[10px] text-white/60">{roleLabel}</p>
            </div>
          </div>
          <button onClick={doLogout} className="flex w-full items-center justify-center gap-2 rounded-lg bg-white/10 py-2 text-xs font-semibold text-white hover:bg-white/20">
            <LogOut size={14} /> Sign out
          </button>
          <Link to="/" className="mt-1.5 block text-center text-[10px] text-white/50 hover:text-white">← Public homepage</Link>
        </div>
      </aside>

      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}

      {/* main */}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-surface px-4 py-3 lg:hidden">
          <button onClick={() => setOpen(true)} className="rounded-lg border border-line p-2 text-text" aria-label="Open menu"><Menu size={18} /></button>
          <img src="/img/logo.png" alt="" className="h-8 w-8 rounded-full" />
          <span className="text-xs font-bold text-brand-ink">{roleLabel}</span>
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}

export function PageHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-lg font-extrabold text-text sm:text-xl">{title}</h1>
        {sub && <p className="mt-0.5 text-xs text-muted sm:text-sm">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-surface ${className}`}>{children}</div>;
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-brand" /> {label}
    </div>
  );
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'success' | 'info'; children: ReactNode }) {
  const cls = kind === 'error'
    ? 'border-bad/30 bg-bad/5 text-bad'
    : kind === 'success'
      ? 'border-good/30 bg-good/5 text-good'
      : 'border-brand/30 bg-brand/5 text-brand-ink';
  return <div className={`rounded-lg border px-3 py-2.5 text-sm ${cls}`}>{children}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-line bg-surface px-4 py-10 text-center text-sm text-muted">{children}</div>;
}
