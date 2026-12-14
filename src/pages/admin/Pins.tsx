import { useEffect, useState } from 'react';
import { api, fmtDate, termLabel, ApiError } from '../../lib/api';
import { PageHead, Card, Spinner, Alert, Empty } from './AdminLayout';
import { Modal, Field, INPUT } from './Students';
import { KeyRound, Plus, Ban, Copy, Check } from 'lucide-react';

interface IssuedPin { student_id: number; full_name: string; admission_no: string; pin: string }

export default function Pins() {
  const [lookup, setLookup] = useState<any>(null);
  const [pins, setPins] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [showGen, setShowGen] = useState(false);
  const [issued, setIssued] = useState<{ batch: string; pins: IssuedPin[] } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = () => {
    setLoading(true);
    Promise.all([api('/structure/lookup'), api('/pins')])
      .then(([l, p]) => { setLookup(l); setPins(p.pins); })
      .catch((e) => setErr(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const copyIssued = () => {
    if (!issued) return;
    const txt = issued.pins.map((p) => `${p.admission_no}\t${p.full_name}\t${p.pin}`).join('\n');
    navigator.clipboard.writeText(txt).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  };

  return (
    <>
      <PageHead title="Result PINs" sub="PINs are stored as hashes — a PIN is shown once, when generated" right={
        <button onClick={() => setShowGen(true)} className="flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-deep"><Plus size={15} /> Generate PINs</button>
      } />
      {msg && <div className="mb-3"><Alert kind="success">{msg}</Alert></div>}
      {err && <div className="mb-3"><Alert>{err}</Alert></div>}

      {issued && (
        <Card className="mb-5 border-brand/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-brand-ink"><KeyRound size={15} /> Batch {issued.batch} — copy these now</h2>
              <p className="text-xs text-muted">This is the only time these PINs will be visible. Print or copy them to hand to parents.</p>
            </div>
            <div className="flex gap-2">
              <button onClick={copyIssued} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-text hover:border-brand">{copied ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy all</>}</button>
              <button onClick={() => window.print()} className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-text">Print</button>
              <button onClick={() => setIssued(null)} className="rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white">Done</button>
            </div>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead><tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted"><th className="py-2 pr-3 font-bold">Admission No</th><th className="py-2 pr-3 font-bold">Student</th><th className="py-2 font-bold">Result PIN</th></tr></thead>
              <tbody>
                {issued.pins.map((p) => (
                  <tr key={p.student_id} className="border-b border-line/50 last:border-0">
                    <td className="py-2 pr-3 tabular text-muted">{p.admission_no}</td>
                    <td className="py-2 pr-3 font-semibold text-text">{p.full_name}</td>
                    <td className="py-2 font-mono font-bold tracking-wider text-brand">{p.pin}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card>
        {loading ? <Spinner /> : pins.length === 0 ? <Empty>No PINs generated yet. Generate a batch for a class arm before results are published.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
                  <th className="px-4 py-2.5 font-bold">Student</th>
                  <th className="px-3 py-2.5 font-bold">Session · Term</th>
                  <th className="px-3 py-2.5 font-bold">Batch</th>
                  <th className="px-3 py-2.5 text-center font-bold">Uses</th>
                  <th className="px-3 py-2.5 font-bold">Status</th>
                  <th className="px-3 py-2.5 font-bold">Created</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {pins.map((p) => (
                  <tr key={p.id} className="border-b border-line/60 last:border-0">
                    <td className="px-4 py-2.5"><p className="font-semibold text-text">{p.full_name || '—'}</p><p className="text-[11px] text-muted tabular">{p.admission_no}</p></td>
                    <td className="px-3 py-2.5 text-xs text-muted">{p.session_name || 'Any'} · {p.term_number ? termLabel(p.term_number) : 'Any'}</td>
                    <td className="px-3 py-2.5 font-mono text-xs text-muted">{p.batch}</td>
                    <td className="px-3 py-2.5 text-center tabular text-muted">{p.uses}</td>
                    <td className="px-3 py-2.5"><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${p.active ? 'bg-good/10 text-good' : 'bg-bg text-muted'}`}>{p.active ? 'ACTIVE' : 'REVOKED'}</span></td>
                    <td className="px-3 py-2.5 text-xs text-muted">{fmtDate(p.created_at)}</td>
                    <td className="px-3 py-2.5 text-right">
                      {p.active && <button onClick={async () => { await api(`/pins/${p.id}/revoke`, { body: {} }); setMsg('PIN revoked'); load(); }} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-bad hover:border-bad"><Ban size={13} /> Revoke</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {showGen && lookup && (
        <Modal title="Generate result PINs" onClose={() => setShowGen(false)}>
          <GenForm lookup={lookup} onClose={() => setShowGen(false)} onDone={(r) => { setShowGen(false); setIssued(r); load(); }} />
        </Modal>
      )}
    </>
  );
}

function GenForm({ lookup, onClose, onDone }: { lookup: any; onClose: () => void; onDone: (r: { batch: string; pins: IssuedPin[] }) => void }) {
  const [classId, setClassId] = useState('');
  const [armId, setArmId] = useState('');
  const [termId, setTermId] = useState(String(lookup.terms.find((t: any) => t.is_current)?.id || ''));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const arms = lookup.arms.filter((a: any) => a.class_id === Number(classId));

  const submit = async () => {
    setErr('');
    if (!classId || !armId) return setErr('Choose a class and arm');
    setBusy(true);
    try {
      const r = await api('/pins/generate', { body: { class_id: Number(classId), arm_id: Number(armId), term_id: termId ? Number(termId) : null } });
      onDone({ batch: r.batch, pins: r.pins });
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not generate'); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      {err && <Alert>{err}</Alert>}
      <Alert kind="info">One PIN is generated for every active student in the chosen class arm. The PINs appear once, right after generation — save them before closing.</Alert>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Class *"><select value={classId} onChange={(e) => { const v = e.target.value; setClassId(v); const opts = lookup.arms.filter((a: any) => a.class_id === Number(v)); setArmId(opts.length === 1 ? String(opts[0].id) : ''); }} className={INPUT}><option value="">Select…</option>{lookup.classes.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        {arms.length !== 1 && <Field label="Arm *"><select value={armId} onChange={(e) => setArmId(e.target.value)} className={INPUT} disabled={!classId}><option value="">Select…</option>{arms.map((a: any) => <option key={a.id} value={a.id}>Arm {a.name}</option>)}</select></Field>}
      </div>
      <Field label="For which term?">
        <select value={termId} onChange={(e) => setTermId(e.target.value)} className={INPUT}>
          <option value="">Any term (not term-specific)</option>
          {lookup.terms.map((t: any) => {
            const ses = lookup.sessions.find((s: any) => s.id === t.session_id);
            return <option key={t.id} value={t.id}>{ses?.name} · {termLabel(t.number)}</option>;
          })}
        </select>
      </Field>
      <div className="flex justify-end gap-2 pt-2">
        <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
        <button disabled={busy} onClick={submit} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy ? 'Generating…' : 'Generate PINs'}</button>
      </div>
    </div>
  );
}
