import React, { useEffect, useState, createContext, useContext } from 'react';
import { Routes, Route, Navigate, Link, useNavigate, useLocation } from 'react-router-dom';
import { api, type Me } from './lib/api';
import Landing from './pages/Landing';
import CheckResult from './pages/CheckResult';
import Login from './pages/Login';
import AdminLayout from './pages/admin/AdminLayout';
import AdminOverview from './pages/admin/Overview';
import Students from './pages/admin/Students';
import StudentProfile from './pages/admin/StudentProfile';
import Teachers from './pages/admin/Teachers';
import Structure from './pages/admin/Structure';
import Pins from './pages/admin/Pins';
import ResultsControl from './pages/admin/Results';
import Grading from './pages/admin/Grading';
import Analytics from './pages/admin/Analytics';
import Sessions from './pages/admin/Sessions';
import TeacherHome from './pages/teacher/TeacherHome';
import ScoreEntry from './pages/teacher/ScoreEntry';
import Attendance from './pages/teacher/Attendance';
import Behaviour from './pages/teacher/Behaviour';
import Broadsheet from './pages/Broadsheet';
import Settings from './pages/admin/Settings';
import ForcePassword from './pages/ForcePassword';
import Comments from './pages/teacher/Comments';

export interface AuthState {
  me: Me | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthCtx = createContext<AuthState>({ me: null, loading: true, refresh: async () => {}, logout: async () => {} });
export const useAuth = () => useContext(AuthCtx);

function Protected({ roles, children }: { roles?: string[]; children: React.ReactElement }) {
  const { me, loading } = useAuth();
  if (loading) return <Boot />;
  if (!me) return <Navigate to="/login" replace />;
  if (me.must_change_password) return <ForcePassword />;
  if (roles && !roles.includes(me.role)) return <Navigate to="/app" replace />;
  return children;
}

function Boot() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg">
      <div className="flex flex-col items-center gap-4">
        <img src="/img/logo.png" alt="" className="h-16 w-16 animate-pulse rounded-full" />
        <div className="h-1 w-40 overflow-hidden rounded-full bg-line">
          <div className="h-full w-1/2 animate-[slide_1.1s_ease-in-out_infinite] rounded-full bg-brand" />
        </div>
        <p className="text-xs font-medium tracking-wide text-muted">ACQUIRED EDUCATIONAL CONSULT</p>
      </div>
      <style>{`@keyframes slide {0%{transform:translateX(-100%)}100%{transform:translateX(220%)}}`}</style>
    </div>
  );
}

function Home() {
  const { me, loading } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (!loading && me) navigate('/app', { replace: true });
  }, [me, loading, navigate]);
  return <Landing />;
}

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const location = useLocation();

  const refresh = async () => {
    try {
      const r = await api<{ user: Me }>('/auth/me');
      setMe(r.user);
    } catch {
      setMe(null);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { refresh(); }, []);

  const logout = async () => {
    try { await api('/auth/logout', { method: 'POST', body: {} }); } catch { /* ignore */ }
    setMe(null);
  };

  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);

  return (
    <AuthCtx.Provider value={{ me, loading, refresh, logout }}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/check" element={<CheckResult />} />
        <Route path="/login" element={<Login />} />
        <Route
          path="/app"
          element={
            <Protected>
              <>
                {null}
              </>
            </Protected>
          }
        />
        <Route path="/app/*" element={<Protected>{me && me.role === 'teacher' ? <TeacherArea /> : <AdminArea />}</Protected>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AuthCtx.Provider>
  );
}

function TeacherArea() {
  return (
    <AdminLayout teacherMode>
      <Routes>
        <Route index element={<TeacherHome />} />
        <Route path="scores" element={<ScoreEntry />} />
        <Route path="attendance" element={<Attendance />} />
        <Route path="behaviour" element={<Behaviour />} />
        <Route path="comments" element={<Comments />} />
        <Route path="broadsheet" element={<Broadsheet teacherMode />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/app" replace />} />
      </Routes>
    </AdminLayout>
  );
}

function AdminArea() {
  const { me } = useAuth();
  const isSuper = me?.role === 'super_admin';
  return (
    <AdminLayout>
      <Routes>
        <Route index element={<AdminOverview />} />
        <Route path="students" element={<Students />} />
        <Route path="students/:id" element={<StudentProfile />} />
        <Route path="teachers" element={<Teachers />} />
        <Route path="structure" element={<Structure />} />
        <Route path="sessions" element={<Sessions />} />
        <Route path="results" element={<ResultsControl />} />
        <Route path="broadsheet" element={<Broadsheet />} />
        <Route path="pins" element={<Pins />} />
        <Route path="grading" element={<Grading />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/app" replace />} />
      </Routes>
    </AdminLayout>
  );
}

function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg p-6 text-center">
      <img src="/img/logo.png" alt="" className="h-16 w-16 rounded-full" />
      <h1 className="text-xl font-bold text-text">Page not found</h1>
      <p className="text-sm text-muted">That address does not exist on this portal.</p>
      <Link to="/" className="mt-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">Back to the homepage</Link>
    </div>
  );
}
