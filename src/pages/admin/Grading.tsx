import { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { PageHead, Card, Spinner, Alert } from './AdminLayout';
import { INPUT } from './Students';
import { Plus, Trash2, Save } from 'lucide-react';

interface Band { id?: number; min_mark: number; max_mark: number; grade: string; remark: string }

export default function Grading() {
  const [scales, setScales] = useState<any[]>([]);
  const [bands, setBands] = useState<Band[]>([]);
  const [scaleId, setScaleId] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api('/structure/grading').then((r) => {
    setScales(r.scales);
    const def = r.scales.find((s: any) => s.is_default) || r.scales[0];
    if (def) { setScaleId(def.id); setBands(r.bands.filter((b: any) => b.scale_id === def.id).map((b: any) => ({ ...b, min_mark: Number(b.min_mark), max_mark: Number(b.max_mark) }))); }
  }).catch((e) => setErr(e.message));
  useEffect(() => { void load(); }, []);

  const setBand = (i: number, patch: Partial<Band>) => setBands((bs) => bs.map((b, j) => j === i ? { ...b, ...patch } : b));

  const save = async () => {
    if (!scaleId) return;
    setErr(''); setMsg(''); setBusy(true);
    try {
      await api(`/structure/grading/${scaleId}`, { method: 'PUT', body: { bands } });
      setMsg('Grading scale saved. New grades apply everywhere immediately.');
      load();
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not save'); } finally { setBusy(false); }
  };

  if (err && !bands.length) return <Alert>{err}</Alert>;

  return (
    <>
      <PageHead title="Grading Scale" sub="The bands used to turn a total into a grade and remark" right={
        <button disabled={busy} onClick={save} className="flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-deep disabled:opacity-60"><Save size={15} /> {busy ? 'Saving…' : 'Save scale'}</button>
      } />
      {msg && <div className="mb-3"><Alert kind="success">{msg}</Alert></div>}
      {err && <div className="mb-3"><Alert>{err}</Alert></div>}

      <Card className="p-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold text-text">{scales.find((s) => s.id === scaleId)?.name || 'Scale'}</p>
          <button onClick={() => setBands((b) => [...b, { min_mark: 0, max_mark: 0, grade: '', remark: '' }])} className="flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-brand hover:border-brand"><Plus size={13} /> Add band</button>
        </div>
        <p className="mt-1 text-xs text-muted">A total takes the band whose minimum it reaches — so 79.5 is graded in 70–79 (B), not left blank. Check the boundaries: 80–100, 70–79, 60–69, 50–59, 40–49, 0–39.</p>

        <div className="mt-4 space-y-2">
          {bands.map((b, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_80px_1fr_36px] items-center gap-2">
              <input type="number" value={b.min_mark} onChange={(e) => setBand(i, { min_mark: Number(e.target.value) })} className={INPUT} placeholder="Min" aria-label="Minimum mark" />
              <input type="number" value={b.max_mark} onChange={(e) => setBand(i, { max_mark: Number(e.target.value) })} className={INPUT} placeholder="Max" aria-label="Maximum mark" />
              <input value={b.grade} onChange={(e) => setBand(i, { grade: e.target.value.toUpperCase().slice(0, 2) })} className={`${INPUT} text-center font-bold`} placeholder="A" aria-label="Grade" />
              <input value={b.remark} onChange={(e) => setBand(i, { remark: e.target.value })} className={INPUT} placeholder="Remark e.g. Excellent" aria-label="Remark" />
              <button onClick={() => setBands((bs) => bs.filter((_, j) => j !== i))} className="rounded-lg border border-line p-2 text-bad hover:border-bad" aria-label="Remove band"><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      </Card>

      <p className="mt-3 text-xs text-muted">Grade boundaries are a policy decision — the school sets them; the system only applies them consistently.</p>
    </>
  );
}
