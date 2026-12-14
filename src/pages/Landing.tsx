import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import {
  GraduationCap, ShieldCheck, FileText, Phone, Mail, MapPin, ArrowRight, CheckCircle2, Lock, Users,
} from 'lucide-react';

interface School { name?: string; motto?: string; address?: string; phone?: string; email?: string; }

export default function Landing() {
  const [school, setSchool] = useState<School>({
    name: 'ACQUIRED EDUCATIONAL CONSULT',
    motto: 'BUILDING NEW GENERATION',
    address: 'Lagos, Nigeria',
  });

  useEffect(() => {
    fetch('/api/public/school').then((r) => r.json()).then((d) => {
      if (d && d.school) setSchool(d.school);
    }).catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-bg">
      {/* top band */}
      <div className="bg-brand-deep text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-2 text-xs sm:px-6">
          <span className="font-medium tracking-wide">Building New Generation</span>
          <span className="hidden items-center gap-1.5 sm:flex">
            <Lock size={12} /> Secure result portal
          </span>
        </div>
      </div>

      {/* header */}
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link to="/" className="flex items-center gap-3">
            <img src="/img/logo.png" alt="ACQUIRED EDUCATIONAL CONSULT logo" className="h-12 w-12 rounded-full ring-1 ring-line sm:h-14 sm:w-14" />
            <span className="leading-tight">
              <span className="block text-sm font-extrabold tracking-wide text-brand-ink sm:text-base">ACQUIRED EDUCATIONAL CONSULT</span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-muted sm:text-[11px]">{school.motto}</span>
            </span>
          </Link>
          <nav className="flex items-center gap-2">
            <Link to="/check" className="hidden rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-text hover:border-brand hover:text-brand sm:block">
              Check Result
            </Link>
            <Link to="/login" className="rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-deep">
              Staff Login
            </Link>
          </nav>
        </div>
      </header>

      {/* hero */}
      <section className="relative overflow-hidden border-b border-line bg-linear-to-b from-brand-ink to-brand-deep">
        <div className="pointer-events-none absolute inset-0 opacity-[0.07]" aria-hidden
             style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, #fff 1px, transparent 0)', backgroundSize: '26px 26px' }} />
        <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[1.25fr_1fr] lg:items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-white ring-1 ring-white/20">
              <GraduationCap size={13} /> School Management &amp; Result Portal
            </span>
            <h1 className="mt-5 text-3xl font-extrabold leading-tight text-white sm:text-5xl">
              Welcome to <span className="text-white">{school.name}</span>
            </h1>
            <p className="mt-3 text-base font-medium text-white/90 sm:text-lg">{school.motto}</p>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/80 sm:text-base">
              One place for our school community — administrators register students, teachers enter scores,
              the principal approves results, and parents or students check and download official report
              cards online.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link to="/check" className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-brand-ink shadow-lg hover:bg-blue-50">
                <FileText size={17} /> Student Result Checking
              </Link>
              <Link to="/login" className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-bold text-white hover:bg-white/20">
                <ShieldCheck size={17} /> Staff Login
              </Link>
            </div>
          </div>
          <div className="hidden justify-center lg:flex">
            <div className="rounded-3xl bg-white/10 p-3 ring-1 ring-white/20">
              <img src="/img/logo.png" alt="School crest" className="h-64 w-64 rounded-2xl object-cover" />
            </div>
          </div>
        </div>
      </section>

      {/* about */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-brand">About the institution</h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
              {school.name} is an educational institution in Lagos, Nigeria, committed to raising a new
              generation of disciplined, well-taught learners. Our school runs Primary and Secondary
              sections, with continuous assessment and examination records kept accurately for every student.
            </p>
            <ul className="mt-5 grid gap-2.5 text-sm text-text sm:grid-cols-2">
              {[
                'Primary & Secondary sections (Basic 1 – SS 3)',
                'Continuous assessment: CA1, CA2 and Examination',
                'Automatic grading and class positions',
                'Official report cards parents can download',
              ].map((t) => (
                <li key={t} className="flex items-start gap-2">
                  <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-brand" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-5">
            <h3 className="text-sm font-bold text-text">Verification</h3>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Every result checked here is an official record approved by the principal and published by the
              school. Unapproved results never appear in this portal.
            </p>
            <div className="mt-4 rounded-xl bg-bg p-3 text-xs text-muted">
              <p className="flex items-center gap-2 font-semibold text-text"><ShieldCheck size={15} className="text-brand" /> How checking works</p>
              <ol className="mt-2 list-decimal space-y-1 pl-4">
                <li>Enter your admission number and result PIN</li>
                <li>Choose your academic session and term</li>
                <li>View, print or download your report card</li>
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* quick links */}
      <section className="border-y border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-4 px-4 py-12 sm:px-6 md:grid-cols-2">
          <Link to="/check" className="group flex items-center gap-4 rounded-2xl border border-line bg-surface p-5 transition hover:border-brand hover:shadow-md">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand"><FileText size={22} /></span>
            <span className="flex-1">
              <span className="block text-base font-bold text-text">Student Result Checking</span>
              <span className="block text-sm text-muted">Students and parents check and download report cards</span>
            </span>
            <ArrowRight size={18} className="text-muted transition group-hover:translate-x-0.5 group-hover:text-brand" />
          </Link>
          <Link to="/login" className="group flex items-center gap-4 rounded-2xl border border-line bg-surface p-5 transition hover:border-brand hover:shadow-md">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand"><Users size={22} /></span>
            <span className="flex-1">
              <span className="block text-base font-bold text-text">Staff Login</span>
              <span className="block text-sm text-muted">Administrator, Principal and Teacher access</span>
            </span>
            <ArrowRight size={18} className="text-muted transition group-hover:translate-x-0.5 group-hover:text-brand" />
          </Link>
        </div>
      </section>

      {/* contact */}
      <section id="contact" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-brand">Contact and support</h2>
        <h3 className="mt-2 text-xl font-extrabold text-text sm:text-2xl">We are here to help</h3>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {[
            { icon: Phone, label: 'Phone', value: school.phone || '0803 000 0000' },
            { icon: Mail, label: 'Email', value: school.email || 'info@acquirededucationalconsult.com' },
            { icon: MapPin, label: 'Address', value: school.address || 'Lagos, Nigeria' },
          ].map((c) => (
            <div key={c.label} className="rounded-2xl border border-line bg-surface p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand/10 text-brand"><c.icon size={18} /></span>
              <p className="mt-3 text-xs font-bold uppercase tracking-wider text-muted">{c.label}</p>
              <p className="mt-1 text-sm font-semibold text-text">{c.value}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-muted">
          For result PINs and enquiries about a report card, contact the school office.
        </p>
      </section>

      {/* footer */}
      <footer className="bg-brand-ink text-white/85">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 py-9 text-center sm:px-6">
          <img src="/img/logo.png" alt="" className="h-12 w-12 rounded-full" />
          <p className="text-sm font-extrabold tracking-wide text-white">{school.name}</p>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/60">{school.motto}</p>
          <p className="text-xs text-white/50">© {new Date().getFullYear()} {school.name}. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
