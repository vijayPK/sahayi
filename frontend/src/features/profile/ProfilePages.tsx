import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { Alert, EmptyState, Loading, PageTitle } from '../../components/Feedback';
import { authApi, jobsApi, notificationsApi } from '../../services/endpoints';
import type { Category, NotificationItem } from '../../types/api';

function dateTime(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export function ProfilePage() {
  const { user, updateUser, signOut } = useAuth();
  const navigate = useNavigate();
  const [categories, setCategories] = useState<Category[]>([]);
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [mobileNumber, setMobileNumber] = useState(user?.mobileNumber || '');
  const [placeName, setPlaceName] = useState(user?.placeName || '');
  const [profileError, setProfileError] = useState('');
  const [profileMessage, setProfileMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    jobsApi.categories().then((items) => {
      if (active) setCategories(items);
    }).catch((reason: unknown) => {
      if (active) setProfileError(reason instanceof Error ? reason.message : 'Categories could not be loaded.');
    });
    return () => { active = false; };
  }, []);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setProfileError('');
    setProfileMessage('');
    try {
      const response = await authApi.updateProfile({
        fullName,
        email,
        mobileNumber,
        placeName: placeName || null,
      });
      updateUser(response.user);
      if (response.emailVerificationRequired) {
        setProfileMessage('Your email changed. Verify the new address before signing in again.');
        await signOut();
        navigate('/login', { replace: true });
        return;
      }
      setProfileMessage('Your profile was updated.');
    } catch (reason) {
      setProfileError(reason instanceof Error ? reason.message : 'Your profile could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setPasswordError('');
    setPasswordMessage('');
    try {
      const response = await authApi.changePassword({ currentPassword, newPassword });
      setPasswordMessage(response.message);
      setCurrentPassword('');
      setNewPassword('');
      await signOut();
      navigate('/login', { replace: true });
    } catch (reason) {
      setPasswordError(reason instanceof Error ? reason.message : 'Password could not be changed.');
    } finally {
      setBusy(false);
    }
  }

  if (!user) return <Loading />;
  const categoryNames = user.employeeCategories.map((slug) =>
    categories.find((category) => category.id === slug)?.name || slug);

  return (
    <>
      <PageTitle eyebrow="Your account" title="My profile" />
      <section className="card profile-summary">
        <span className="profile-avatar">{user.fullName.slice(0, 1).toUpperCase()}</span>
        <div><h2>{user.fullName}</h2><p>{user.email} · {user.mobileNumber}</p><div className="chip-row">{user.roles.map((role) => <span className="category-chip" key={role}>{role === 'JOB_POSTER' ? 'Job Poster' : 'Employee'}</span>)}</div></div>
      </section>
      <div className="profile-grid">
        <form className="card form-stack" onSubmit={saveProfile}>
          <div><h2>Personal details</h2><p className="muted">Update fields supported by your account API.</p></div>
          {profileError && <Alert>{profileError}</Alert>}
          {profileMessage && <Alert kind="success">{profileMessage}</Alert>}
          <label>Full name<input autoComplete="name" maxLength={120} value={fullName} onChange={(event) => setFullName(event.target.value)} required /></label>
          <label>Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
          <label>Mobile number<input type="tel" autoComplete="tel" value={mobileNumber} onChange={(event) => setMobileNumber(event.target.value)} required /></label>
          <label>General area name<input maxLength={160} value={placeName} onChange={(event) => setPlaceName(event.target.value)} /></label>
          <button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
        </form>
        <div className="card form-stack">
          <div><h2>Employee service profile</h2><p className="muted">These private values help match nearby work.</p></div>
          <div className="read-only-field"><span>Availability</span><b>{user.availabilityStatus || 'Not set'}</b></div>
          <div className="read-only-field"><span>Saved coordinates</span><b>{user.location ? `${user.location.latitude.toFixed(5)}, ${user.location.longitude.toFixed(5)}` : 'Not set'}</b></div>
          <div className="read-only-field"><span>Work categories</span><b>{categoryNames.length ? categoryNames.join(', ') : 'None selected'}</b></div>
          <Alert kind="info">The current API does not provide an endpoint to update employee location or work categories. You can set them during Employee registration.</Alert>
        </div>
      </div>
      <form className="card form-stack password-card" onSubmit={changePassword}>
        <div><h2>Change password</h2><p className="muted">Changing your password revokes sessions. You’ll sign in again afterward.</p></div>
        {passwordError && <Alert>{passwordError}</Alert>}
        {passwordMessage && <Alert kind="success">{passwordMessage}</Alert>}
        <label>Current password<input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required /></label>
        <label>New password <span className="field-hint">At least 12 characters</span><input type="password" autoComplete="new-password" minLength={12} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required /></label>
        <button className="button button-secondary" disabled={busy}>{busy ? 'Updating…' : 'Change password'}</button>
      </form>
    </>
  );
}

export function NotificationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const limit = 20;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([
      notificationsApi.list(page, limit),
      notificationsApi.unreadCount(),
    ]).then(([list, count]) => {
      if (!active) return;
      setNotifications(list.notifications);
      setTotal(list.total);
      setUnreadCount(count.unreadCount);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Notifications could not be loaded.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [page, refresh]);

  async function markAllRead() {
    setBusy(true);
    setError('');
    try {
      await notificationsApi.markAllRead();
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Notifications could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  async function openNotification(item: NotificationItem) {
    setError('');
    if (!item.readAt) {
      try {
        await notificationsApi.markRead(item.id);
        const now = new Date().toISOString();
        setNotifications((current) => current.map((notification) =>
          notification.id === item.id ? { ...notification, readAt: now } : notification));
        setUnreadCount((current) => Math.max(0, current - 1));
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'The notification could not be marked read.');
        return;
      }
    }
    if (item.referenceType === 'job' && item.referenceId) {
      if (user?.activeRole === 'EMPLOYEE') {
        navigate(item.occurrenceId
          ? `/app/employee/jobs/${item.referenceId}/${item.occurrenceId}`
          : `/app/employee/jobs/${item.referenceId}`);
      } else {
        navigate(`/app/poster/jobs/${item.referenceId}`);
      }
    } else {
      setRefresh((value) => value + 1);
    }
  }

  return (
    <>
      <PageTitle eyebrow="Stay in the loop" title="Notifications">
        {unreadCount > 0 && <button className="button button-secondary" disabled={busy} onClick={() => void markAllRead()}>{busy ? 'Updating…' : 'Mark all read'}</button>}
      </PageTitle>
      <p className="muted">{unreadCount} unread notification{unreadCount === 1 ? '' : 's'}</p>
      {error && <Alert>{error}</Alert>}
      {loading ? <Loading label="Loading notifications" /> : notifications.length === 0
        ? <EmptyState title="You’re all caught up">New updates about your jobs and assignments will appear here.</EmptyState>
        : <div className="notification-list">{notifications.map((item) => <button className={`notification-card ${item.readAt ? '' : 'notification-unread'}`} key={item.id} onClick={() => void openNotification(item)}>
          <span className="notification-mark">{item.readAt ? '○' : '●'}</span><span className="notification-copy"><b>{item.title}</b><span>{item.body}</span><small>{dateTime(item.createdAt)}</small></span><span className="chevron" aria-hidden="true">→</span>
        </button>)}</div>}
      {total > limit && <div className="pagination"><button className="button button-secondary" disabled={page === 1 || loading} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {page} · {total} notifications</span><button className="button button-secondary" disabled={page * limit >= total || loading} onClick={() => setPage((value) => value + 1)}>Next</button></div>}
      <p className="field-hint">Push delivery is not required for this in-app inbox. Notification previews contain only API-provided text.</p>
    </>
  );
}
