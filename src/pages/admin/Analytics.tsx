import { useEffect, useState } from 'react';
import { api, termLabel } from '../../lib/api';
import { PageHead, Card, Spinner, Alert } from './AdminLayout';
import { INPUT } from './Students';
import { TrendingUp, TrendingDown, Users, BookOpen } from 'lucide-react';

export default function Analytics() {
  const [lookup, setLookup] = useState<any>(null);
  const [termId, setTermId] = useState('');
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api('/structure/lookup').then((l) => {
      setLookup(l);
      const cur = l.terms.find((t: any) => t.is_current);
      if (cur) setTermId(String(cur.id));
    });
  }, []);

  useEffect(() => {
    if (!termId) return;
    setData(null); setErr('');
    api(`/results/analytics?term_id=${termId}`).then(setData).catch((e) => setErr(e.message));
  }, [termId]);

  if (err) return <Alert>{err}</Alert>;

  return (
    <>
      <PageHead title="Academic Analytics" sub="School performance for the selected term" right={
        <select value={termId} onChange={(e) => setTermId(e.target.value)} className={`${INPUT} w-auto`}>
          {(lookup?.terms || []).filter((t: any) => lookup.sessions.find((s: any) => s.id === t.session_id && !s.archived)).map((t: any) => {
            const ses = lookup.sessions.find((s: any) => s.id === t.session_id);
            return <option key={t.id} value={t.id}>{ses?.name} · {termLabel(t.number)}</option>;
          })}
        </select>
      } />
      {!data ? <Spinner label="Crunching the numbers…" /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <Stat label="School average" value={data.overall.average !== null ? `${data.overall.average}%` : '—'} icon={<TrendingUp size={17} />} />
            <Stat label="Students with scores" value={data.overall.students} icon={<Users size={17} />} />
            <Stat label="Score entries" value={data.overall.entries} icon={<BookOpen size={17} />} />
            <Stat label="Attendance" value={data.attendance.total ? `${Math.round(((data.attendance.present + data.attendance.late) / data.attendance.total) * 100)}%` : '—'} icon={<TrendingUp size={17} />} />
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="text-sm font-bold text-text">Class averages</h2>
              {data.classes.length === 0 ? <p className="mt-3 text-sm text-muted">No scores yet this term.</p> : (
                <ul className="mt-3 space-y-2">
                  {data.classes.map((c: any) => (
                    <li key={c.class_name} className="flex items-center gap-3 text-sm">
                      <span className="w-28 shrink-0 truncate text-xs font-semibold text-muted">{c.class_name}</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-bg">
                        <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, c.average || 0)}%` }} />
                      </div>
                      <span className="w-16 text-right text-xs font-bold tabular text-text">{c.average !== null ? `${c.average}%` : '—'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="p-4">
              <h2 className="text-sm font-bold text-text">Subject performance</h2>
              {data.subjects.length === 0 ? <p className="mt-3 text-sm text-muted">No scores yet.</p> : (
                <ul className="mt-3 space-y-1.5">
                  {data.subjects.slice(0, 12).map((s: any) => (
                    <li key={s.subject} className="flex items-center justify-between text-xs">
                      <span className="truncate text-text">{s.subject}</span>
                      <span className="ml-2 shrink-0 font-bold tabular text-brand">{s.average}%</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="p-4">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-text"><TrendingUp size={15} className="text-good" /> Best-performing students</h2>
              {data.top.length === 0 ? <p className="mt-3 text-sm text-muted">No scores yet.</p> : (
                <table className="mt-3 w-full text-xs">
                  <tbody>
                    {data.top.map((s: any, i: number) => (
                      <tr key={s.id} className="border-b border-line/50 last:border-0">
                        <td className="py-1.5 pr-2 font-bold text-muted">{i + 1}</td>
                        <td className="py-1.5 pr-2 font-semibold text-text">{s.full_name}</td>
                        <td className="py-1.5 pr-2 text-muted">{s.class_name} {s.arm_name}</td>
                        <td className="py-1.5 text-right font-bold tabular text-good">{s.average}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>

            <Card className="p-4">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-text"><TrendingDown size={15} className="text-bad" /> Students needing support <span className="text-[10px] font-normal text-muted">(below 40%)</span></h2>
              {data.support.length === 0 ? <p className="mt-3 text-sm text-muted">No student is below 40% this term.</p> : (
                <table className="mt-3 w-full text-xs">
                  <tbody>
                    {data.support.map((s: any) => (
                      <tr key={s.id} className="border-b border-line/50 last:border-0">
                        <td className="py-1.5 pr-2 font-semibold text-text">{s.full_name}</td>
                        <td className="py-1.5 pr-2 text-muted">{s.class_name} {s.arm_name}</td>
                        <td className="py-1.5 text-right font-bold tabular text-bad">{s.average}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}

function Stat({ label, value, icon }: { label: string; value: any; icon: React.ReactNode }) {
  return (
    <Card className="p-4">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand/10 text-brand">{icon}</span>
      <p className="mt-2 text-2xl font-extrabold tabular text-text">{value}</p>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</p>
    </Card>
  );
}
