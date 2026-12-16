import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, termLabel } from '../../lib/api';
import { useAuth } from '../../App';
import { PageHead, Card, Spinner } from './AdminLayout';
import { Users, GraduationCap, Layers, BookOpen, CheckCircle2, Clock3, KeyRound, Activity, ChevronDown, ChevronUp } from 'lucide-react';

interface Overview {
  counts: { students: number; teachers: number; classes: number; subjects: number; published: number; pending: number; pins: number };
  current_session: { id: number; name: string } | null;
  current_term: { id: number; number: number; session_name: string } | null;
  recent: { at: string; actor: string; role: string; action: string; entity?: string; entity_id?: string }[];
}

export default function Overview() {
  const { me } = useAuth();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [openActivity, setOpenActivity] = useState(false);

  useEffect(() => {
    api<Overview>('/admin/overview').then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="text-sm text-bad">{error}</p>;
  if (!data) return <Spinner />;

  const tiles = [
    { label: 'Registered Students', value: data.counts.students, icon: Users, to: '/app/students' },
    { label: 'Teachers', value: data.counts.teachers, icon: GraduationCap, to: '/app/teachers' },
    { label: 'Classes', value: data.counts.classes, icon: Layers, to: '/app/structure' },
    { label: 'Subjects', value: data.counts.subjects, icon: BookOpen, to: '/app/structure' },
    { label: 'Published Results', value: data.counts.published, icon: CheckCircle2, to: '/app/results' },
    { label: 'Pending Results', value: data.counts.pending, icon: Clock3, to: '/app/results' },
    { label: 'Active PINs', value: data.counts.pins, icon: KeyRound, to: '/app/pins' },
  ];

  return (
    <>
      <PageHead
        title={`Welcome, ${me?.full_name?.split(' ')[0] || 'Admin'}`}
        sub="School overview at a glance"
      />

      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full border border-line bg-surface px-3 py-1.5 font-semibold text-text">
          Session: <span className="text-brand">{data.current_session?.name || 'Not set'}</span>
        </span>
        <span className="rounded-full border border-line bg-surface px-3 py-1.5 font-semibold text-text">
          Term: <span className="text-brand">{data.current_term ? `${termLabel(data.current_term.number)} · ${data.current_term.session_name}` : 'Not set'}</span>
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <Link to={t.to} key={t.label} className="group rounded-2xl border border-line bg-surface p-4 transition hover:border-brand hover:shadow-sm">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand/10 text-brand"><t.icon size={18} /></span>
            <p className="mt-3 text-2xl font-extrabold tabular text-text">{t.value}</p>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t.label}</p>
          </Link>
        ))}
      </div>

      <Card className="mt-5">
        {/* Recent activity is a dropdown: closed by default so the feed never
            piles up lines on the dashboard; click to open, list scrolls. */}
        <button
          type="button"
          onClick={() => setOpenActivity((v) => !v)}
          className="flex w-full items-center gap-2 border-b border-line px-4 py-3 text-left hover:bg-bg/50"
        >
          <Activity size={16} className="text-brand" />
          <h2 className="text-sm font-bold text-text">Recent activity</h2>
          <span className="ml-auto flex items-center gap-2 text-xs text-muted">
            {data.recent.length > 0 && <span>{data.recent.length} entries</span>}
            {openActivity ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </span>
        </button>
        {openActivity && (
          data.recent.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted">Nothing yet. Actions will show up here as staff work.</p>
          ) : (
            <ul className="max-h-[340px] divide-y divide-line/60 overflow-y-auto">
              {data.recent.map((r, i) => (
                <li key={i} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="font-semibold text-text">{r.actor}</span>{' '}
                    <span className="text-muted">{r.action.replace(/_/g, ' ')}</span>
                    {r.entity && <span className="text-muted"> · {r.entity}</span>}
                  </span>
                  <span className="shrink-0 text-[11px] text-muted">
                    {new Date(r.at).toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </span>
                </li>
              ))}
            </ul>
          )
        )}
      </Card>
    </>
  );
}
