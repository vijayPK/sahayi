import { useEffect, useState, type PropsWithChildren } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { useAuth } from './app/AuthContext';
import { AuthProvider } from './app/AuthProvider';
import { Alert, Loading } from './components/Feedback';
import {
  ForgotPasswordPage,
  LandingPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from './features/auth/AuthPages';
import { EmployeeAcceptedPage, EmployeeDashboardPage, EmployeeJobPage } from './features/employee/EmployeePages';
import { NotificationsPage, ProfilePage } from './features/profile/ProfilePages';
import { PosterDashboardPage, PosterJobCreatePage, PosterJobDetailsPage, PosterJobsPage } from './features/poster/PosterPages';
import { notificationsApi } from './services/endpoints';
import type { AccountRole } from './types/api';

function homePath(role: AccountRole | null): string {
  return role === 'EMPLOYEE' ? '/app/employee/dashboard' : '/app/poster/dashboard';
}

function RequireAuth({ children }: PropsWithChildren) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <Loading label="Starting Sahayi" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}

function RoleGuard({
  role,
  children,
}: PropsWithChildren<{ role: AccountRole }>) {
  const { user, switchRole } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!user?.roles.includes(role)) {
    return (
      <section className="card narrow-card">
        <h1>This workspace is not on your account</h1>
        <p className="muted">Only roles assigned to your account can open this section.</p>
        <Link className="button button-secondary" to={homePath(user?.activeRole ?? null)}>Go to your workspace</Link>
      </section>
    );
  }
  if (user.activeRole !== role) {
    async function activateRole() {
      setBusy(true);
      setError('');
      try {
        await switchRole(role);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Role could not be changed.');
      } finally {
        setBusy(false);
      }
    }
    return (
      <section className="card narrow-card">
        <h1>Switch to {role === 'JOB_POSTER' ? 'Job Poster' : 'Employee'}?</h1>
        <p className="muted">Sahayi uses one account for both roles. Switch your active role to continue.</p>
        {error && <Alert>{error}</Alert>}
        <button className="button button-primary" disabled={busy} onClick={activateRole}>
          {busy ? 'Switching…' : `Switch to ${role === 'JOB_POSTER' ? 'Job Poster' : 'Employee'}`}
        </button>
      </section>
    );
  }
  return children;
}

function DashboardRedirect() {
  const { user } = useAuth();
  return <Navigate to={homePath(user?.activeRole ?? null)} replace />;
}

function AppShell() {
  const { user, switchRole, signOut } = useAuth();
  const navigate = useNavigate();
  const [unreadCount, setUnreadCount] = useState(0);
  const [notice, setNotice] = useState('');
  const [roleBusy, setRoleBusy] = useState(false);
  const isPoster = user?.activeRole === 'JOB_POSTER';

  useEffect(() => {
    let active = true;
    notificationsApi.unreadCount().then(({ unreadCount: count }) => {
      if (active) setUnreadCount(count);
    }).catch((reason: unknown) => {
      if (active) setNotice(reason instanceof Error ? reason.message : 'Unread notifications could not be loaded.');
    });
    return () => { active = false; };
  }, [user?.id]);

  async function changeRole(role: AccountRole) {
    setRoleBusy(true);
    setNotice('');
    try {
      await switchRole(role);
      navigate(homePath(role));
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Role could not be changed.');
    } finally {
      setRoleBusy(false);
    }
  }

  async function logout() {
    setNotice('');
    try {
      await signOut();
    } catch (reason) {
      setNotice(reason instanceof Error
        ? `Signed out on this device, but server logout could not be confirmed: ${reason.message}`
        : 'Signed out on this device, but server logout could not be confirmed.');
    } finally {
      navigate('/login', { replace: true });
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link className="brand sidebar-brand" to="/app">sahayi<span>.</span></Link>
        <div className="sidebar-label">WORKSPACE</div>
        <nav className="sidebar-nav" aria-label="Workspace">
          <Link to={homePath(user?.activeRole ?? null)}><span className="nav-icon">⌂</span>Dashboard</Link>
          {isPoster ? (
            <>
              <Link to="/app/poster/jobs"><span className="nav-icon">▤</span>My jobs</Link>
              <Link to="/app/poster/jobs/new"><span className="nav-icon">＋</span>Post a job</Link>
            </>
          ) : (
            <>
              <Link to="/app/employee/available"><span className="nav-icon">⌕</span>Find work</Link>
              <Link to="/app/employee/accepted"><span className="nav-icon">✓</span>My assignments</Link>
            </>
          )}
          <Link to="/app/notifications"><span className="nav-icon">◷</span>Notifications{unreadCount > 0 && <span className="nav-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}</Link>
          <Link to="/app/profile"><span className="nav-icon">◎</span>My profile</Link>
        </nav>
        <div className="sidebar-bottom">
          {user && user.roles.length > 1 && (
            <label className="role-switcher">Active role
              <select value={user.activeRole ?? ''} disabled={roleBusy} onChange={(event) => void changeRole(event.target.value as AccountRole)}>
                {user.roles.includes('JOB_POSTER') && <option value="JOB_POSTER">Job Poster</option>}
                {user.roles.includes('EMPLOYEE') && <option value="EMPLOYEE">Employee</option>}
              </select>
            </label>
          )}
          <div className="user-chip"><span className="avatar">{user?.fullName.slice(0, 1).toUpperCase()}</span><span className="user-chip-copy"><b>{user?.fullName}</b><small>{user?.activeRole === 'EMPLOYEE' ? 'Employee' : 'Job Poster'}</small></span></div>
          <button className="text-button signout-button" onClick={() => void logout()}>Sign out</button>
        </div>
      </aside>
      <main className="main-panel">
        <header className="topbar">
          <span className="topbar-caption">Your local work community</span>
          <div className="topbar-actions">
            {user && user.roles.length > 1 && (
              <label className="topbar-role">Role
                <select
                  aria-label="Active role"
                  value={user.activeRole ?? ''}
                  disabled={roleBusy}
                  onChange={(event) => void changeRole(event.target.value as AccountRole)}
                >
                  {user.roles.includes('JOB_POSTER') && <option value="JOB_POSTER">Poster</option>}
                  {user.roles.includes('EMPLOYEE') && <option value="EMPLOYEE">Employee</option>}
                </select>
              </label>
            )}
            <Link to="/app/notifications" aria-label={`Notifications, ${unreadCount} unread`}>Notifications{unreadCount > 0 && <span className="topbar-dot" />}</Link>
            <Link to="/app/profile">Profile</Link>
          </div>
        </header>
        <div className="content-area">
          {notice && <Alert>{notice}</Alert>}
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function NotFoundPage() {
  return <main className="auth-page"><section className="auth-card"><span className="eyebrow">404</span><h1>That page isn’t here.</h1><p className="muted">The link may have changed, or you may not have access to this page.</p><Link className="button button-primary" to="/">Back to Sahayi</Link></section></main>;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/app" element={<RequireAuth><AppShell /></RequireAuth>}>
            <Route index element={<DashboardRedirect />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="poster/dashboard" element={<RoleGuard role="JOB_POSTER"><PosterDashboardPage /></RoleGuard>} />
            <Route path="poster/jobs" element={<RoleGuard role="JOB_POSTER"><PosterJobsPage /></RoleGuard>} />
            <Route path="poster/jobs/new" element={<RoleGuard role="JOB_POSTER"><PosterJobCreatePage /></RoleGuard>} />
            <Route path="poster/jobs/:jobId" element={<RoleGuard role="JOB_POSTER"><PosterJobDetailsPage /></RoleGuard>} />
            <Route path="employee/dashboard" element={<RoleGuard role="EMPLOYEE"><EmployeeDashboardPage /></RoleGuard>} />
            <Route path="employee/available" element={<RoleGuard role="EMPLOYEE"><EmployeeDashboardPage discover /></RoleGuard>} />
            <Route path="employee/accepted" element={<RoleGuard role="EMPLOYEE"><EmployeeAcceptedPage /></RoleGuard>} />
            <Route path="employee/jobs/:jobId/:occurrenceId?" element={<RoleGuard role="EMPLOYEE"><EmployeeJobPage /></RoleGuard>} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
