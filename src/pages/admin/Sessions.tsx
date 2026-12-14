import { useEffect, useState } from 'react';
import { api, ApiError, fmtDate, termLabel } from '../../lib/api';
import { PageHead, Card, Spinner, Alert } from './AdminLayout';
import { Modal, Field, INPUT } from './Students';
import { CalendarDays, Plus, CheckCircle2, Archive } from 'lucide-react';

export default function Sessions() {
  const [lookup, setLookup] = useState<any>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [showSession, setShowSession] = useState(false);
  const [showTerm, setShowTerm] = useState(false);

  const load = () => api('/structure/lookup').then(setLookup).catch((e) => setErr(e.message));
  useEffect(() => { void load(); }, []);

  if (err && !lookup) return <Alert>{err}</Alert>;
  if (!lookup) return <Spinner />;

  const act = async (fn: () => Promise<any>, ok: string) => {
    setErr(''); setMsg('');
    try { await fn(); setMsg(ok); load(); } catch (e: any) { setErr(e instanceof ApiError ? e.message : 'Failed'); }
  };

  return (
    <>
      <PageHead title="Sessions & Terms" sub="Academic calendar, term dates and resumption" right={
        <div className="flex gap-2">
          <button onClick={() => setShowTerm(true)} className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-text hover:border-brand"><Plus size={14} /> New term</button>
          <button onClick={() => setShowSession(true)} className="flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-deep"><Plus size={14} /> New session</button>
        </div>
      } />
      {msg && <div className="mb-3"><Alert kind="success">{msg}</Alert></div>}
      {err && <div className="mb-3"><Alert>{err}</Alert></div>}

      <div className="space-y-4">
        {lookup.sessions.map((s: any) => {
          const terms = lookup.terms.filter((t: any) => t.session_id === s.id);
          return (
            <Card key={s.id} className={`p-4 ${s.archived ? 'opacity-70' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand/10 text-brand"><CalendarDays size={18} /></span>
                  <div>
                    <p className="font-extrabold text-text">{s.name}</p>
                    <p className="text-xs text-muted">{fmtDate(s.starts_on)} – {fmtDate(s.ends_on)}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {s.is_current && <span className="flex items-center gap-1 rounded-full bg-good/10 px-2.5 py-1 text-[11px] font-bold text-good"><CheckCircle2 size={12} /> CURRENT</span>}
                  {s.archived && <span className="flex items-center gap-1 rounded-full bg-bg px-2.5 py-1 text-[11px] font-bold text-muted"><Archive size={12} /> ARCHIVED</span>}
                  {!s.is_current && !s.archived && <button onClick={() => act(() => api(`/structure/sessions/${s.id}`, { method: 'PUT', body: { make_current: true } }), `${s.name} is now the current session`)} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-brand hover:border-brand">Make current</button>}
                  {!s.archived && <button onClick={() => { if (confirm(`Archive ${s.name}? Its results stay viewable but it is no longer editable.`)) act(() => api(`/structure/sessions/${s.id}`, { method: 'PUT', body: { archived: true } }), `${s.name} archived`); }} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-muted hover:border-text hover:text-text">Archive</button>}
                  {s.archived && <button onClick={() => act(() => api(`/structure/sessions/${s.id}`, { method: 'PUT', body: { archived: false } }), `${s.name} restored`)} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-brand hover:border-brand">Restore</button>}
                </div>
              </div>

              {terms.length > 0 && (
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  {terms.map((t: any) => (
                    <div key={t.id} className={`rounded-xl border p-3 ${t.is_current ? 'border-brand bg-brand/5' : 'border-line'}`}>
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-bold text-text">{termLabel(t.number)}</p>
                        {t.is_current && <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-white">CURRENT</span>}
                      </div>
                      <p className="mt-1 text-[11px] text-muted">{fmtDate(t.opens_on)} – {fmtDate(t.closes_on)}</p>
                      <p className="text-[11px] text-muted">Next term: {fmtDate(t.next_resumption_on)}</p>
                      {!t.is_current && (
                        <button onClick={() => act(() => api(`/structure/terms/${t.id}`, { method: 'PUT', body: { make_current: true } }), `${termLabel(t.number)} is now current`)} className="mt-2 text-[11px] font-semibold text-brand hover:underline">Set as current term</button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {showSession && (
        <Modal title="Create academic session" onClose={() => setShowSession(false)}>
          <NewSession onClose={() => setShowSession(false)} onDone={() => { setShowSession(false); setMsg('Session created'); load(); }} />
        </Modal>
      )}
      {showTerm && (
        <Modal title="Create term" onClose={() => setShowTerm(false)}>
          <NewTerm sessions={lookup.sessions.filter((s: any) => !s.archived)} onClose={() => setShowTerm(false)} onDone={() => { setShowTerm(false); setMsg('Term created'); load(); }} />
        </Modal>
      )}
    </>
  );
}

function NewSession({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: '', starts_on: '', ends_on: '' });
  const [err, setErr] = useState('');
  const save = async () => {
    try { await api('/structure/sessions', { body: f }); onDone(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <div className="space-y-3">
      {err && <Alert>{err}</Alert>}
      <Field label="Session name *"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="2027/2028" className={INPUT} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Starts"><input type="date" value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value })} className={INPUT} /></Field>
        <Field label="Ends"><input type="date" value={f.ends_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} className={INPUT} /></Field>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
        <button disabled={!f.name.trim()} onClick={save} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Create session</button>
      </div>
    </div>
  );
}

function NewTerm({ sessions, onClose, onDone }: { sessions: any[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ session_id: sessions.find((s: any) => s.is_current)?.id || sessions[0]?.id || '', number: '1', opens_on: '', closes_on: '', next_resumption_on: '' });
  const [err, setErr] = useState('');
  const save = async () => {
    try { await api('/structure/terms', { body: { ...f, session_id: Number(f.session_id), number: Number(f.number) } }); onDone(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <div className="space-y-3">
      {err && <Alert>{err}</Alert>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Session"><select value={f.session_id} onChange={(e) => setF({ ...f, session_id: e.target.value })} className={INPUT}>{sessions.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label="Term"><select value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} className={INPUT}><option value="1">First Term</option><option value="2">Second Term</option><option value="3">Third Term</option></select></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Opens"><input type="date" value={f.opens_on} onChange={(e) => setF({ ...f, opens_on: e.target.value })} className={INPUT} /></Field>
        <Field label="Closes"><input type="date" value={f.closes_on} onChange={(e) => setF({ ...f, closes_on: e.target.value })} className={INPUT} /></Field>
      </div>
      <Field label="Next term resumption"><input type="date" value={f.next_resumption_on} onChange={(e) => setF({ ...f, next_resumption_on: e.target.value })} className={INPUT} /></Field>
      <div className="flex justify-end gap-2 pt-2">
        <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
        <button onClick={save} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">Create term</button>
      </div>
    </div>
  );
}
