import { useEffect, useState } from 'react';
import { api, termLabel } from '../lib/api';
import { PageHead, Card, Spinner, Alert, Empty } from './admin/AdminLayout';
import { INPUT } from './admin/Students';
import { Download, Printer } from 'lucide-react';

export default function Broadsheet({ teacherMode = false }: { teacherMode?: boolean }) {
  const [lookup, setLookup] = useState<any>(null);
  const [termId, setTermId] = useState('');
  const [classId, setClassId] = useState('');
  const [armId, setArmId] = useState('');
  const [sheet, setSheet] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/structure/lookup').then((l) => {
      setLookup(l);
      const cur = l.terms.find((t: any) => t.is_current);
      if (cur) setTermId(String(cur.id));
    });
  }, []);

  const arms = (lookup?.arms || []).filter((a: any) => a.class_id === Number(classId));
  const canLoad = termId && classId && armId;

  const load = () => {
    if (!canLoad) return;
    setBusy(true); setErr(''); setSheet(null);
    api(`/results/broadsheet?class_id=${classId}&arm_id=${armId}&term_id=${termId}`)
      .then(setSheet).catch((e) => setErr(e.message)).finally(() => setBusy(false));
  };
  useEffect(() => { setSheet(null); }, [termId, classId, armId]);

  const exportExcel = async () => {
    if (!sheet) return;
    const XLSX = await import('xlsx');
    const header = ['#', 'Admission No', 'Student', ...sheet.subjects.map((s: any) => s.name), 'Total', 'Average', 'Position'];
    const rows = sheet.rows.map((r: any, i: number) => [
      i + 1, r.admission_no, r.full_name,
      ...r.scores.map((sc: any) => sc.total ?? ''),
      r.total ?? '', r.average ?? '', r.position ?? '',
    ]);
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    ws['!cols'] = [{ wch: 4 }, { wch: 16 }, { wch: 28 }, ...sheet.subjects.map(() => ({ wch: 8 })), { wch: 8 }, { wch: 9 }, { wch: 9 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Broadsheet');
    const term = lookup.terms.find((t: any) => String(t.id) === termId);
    XLSX.writeFile(wb, `broadsheet-${sheet.class_name}-${sheet.arm}-${sheet.term.session_name}-term${sheet.term.number}.xlsx`);
    void term;
  };

  return (
    <>
      <PageHead title="Class Broadsheet" sub="Every student, every subject, with totals, averages and positions" right={
        sheet ? (
          <div className="flex gap-2">
            <button onClick={() => window.print()} className="no-print flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-text hover:border-brand"><Printer size={15} /> Print</button>
            <button onClick={exportExcel} className="no-print flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-deep"><Download size={15} /> Export Excel</button>
          </div>
        ) : undefined
      } />

      <div className="no-print mb-4 flex flex-wrap gap-2">
        <select value={termId} onChange={(e) => setTermId(e.target.value)} className={INPUT}>
          <option value="">Term…</option>
          {(lookup?.terms || []).map((t: any) => {
            const ses = lookup.sessions.find((s: any) => s.id === t.session_id);
            return <option key={t.id} value={t.id}>{ses?.name} · {termLabel(t.number)}</option>;
          })}
        </select>
        <select value={classId} onChange={(e) => { const v = e.target.value; setClassId(v); const opts = (lookup?.arms || []).filter((a: any) => a.class_id === Number(v)); setArmId(opts.length === 1 ? String(opts[0].id) : ''); }} className={INPUT}>
          <option value="">Class…</option>
          {(lookup?.classes || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {arms.length !== 1 && (
        <select value={armId} onChange={(e) => setArmId(e.target.value)} className={INPUT} disabled={!classId}>
          <option value="">Arm…</option>
          {arms.map((a: any) => <option key={a.id} value={a.id}>Arm {a.name}</option>)}
        </select>
        )}
        <button disabled={!canLoad || busy} onClick={load} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Loading…' : 'Build broadsheet'}</button>
      </div>

      {err && <div className="mb-3"><Alert>{err}</Alert></div>}
      {busy && <Spinner label="Building…" />}

      {sheet && (
        sheet.rows.length === 0 ? <Empty>No students in that class arm for this term.</Empty> : (
          <Card className="overflow-hidden print:border-0 print:shadow-none">
            <div className="border-b border-line px-4 py-3">
              <p className="text-sm font-extrabold text-text">ACQUIRED EDUCATIONAL CONSULT — {sheet.class_name} {sheet.arm}</p>
              <p className="text-xs text-muted">{sheet.term.session_name} · {termLabel(sheet.term.number)} · {sheet.rows.length} students</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs tabular">
                <thead>
                  <tr className="bg-brand-ink text-left text-[10px] uppercase tracking-wider text-white">
                    <th className="px-3 py-2 font-bold">#</th>
                    <th className="px-3 py-2 font-bold">Adm. No</th>
                    <th className="sticky left-0 bg-brand-ink px-3 py-2 font-bold">Student</th>
                    {sheet.subjects.map((s: any) => <th key={s.id} className="px-2 py-2 text-center font-bold" title={s.name}>{s.name.split(' ').map((w: string) => w[0]).join('').slice(0, 3)}</th>)}
                    <th className="px-2 py-2 text-center font-bold">Total</th>
                    <th className="px-2 py-2 text-center font-bold">Avg</th>
                    <th className="px-2 py-2 text-center font-bold">Pos</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.rows.map((r: any, i: number) => (
                    <tr key={r.student_id} className="border-b border-line/60 last:border-0">
                      <td className="px-3 py-1.5 text-muted">{i + 1}</td>
                      <td className="px-3 py-1.5 text-muted">{r.admission_no}</td>
                      <td className="sticky left-0 bg-surface px-3 py-1.5 font-semibold text-text">{r.full_name}</td>
                      {r.scores.map((sc: any, j: number) => (
                        <td key={j} className="px-2 py-1.5 text-center text-muted">{sc.total ?? '–'}</td>
                      ))}
                      <td className="px-2 py-1.5 text-center font-bold text-text">{r.total ?? '–'}</td>
                      <td className="px-2 py-1.5 text-center font-bold text-brand">{r.average ?? '–'}</td>
                      <td className="px-2 py-1.5 text-center font-bold text-text">{r.position ?? '–'}{r.tied ? '*' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-line px-4 py-2 text-[10px] text-muted">* tied on average — tied students share the same position. Column headers are subject initials (hover on desktop for the full name).</p>
          </Card>
        )
      )}
    </>
  );
}
