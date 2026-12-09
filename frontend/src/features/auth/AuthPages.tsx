import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { Alert } from '../../components/Feedback';
import { authApi, jobsApi } from '../../services/endpoints';
import type { AccountRole, Category } from '../../types/api';

export function LandingPage() {
  return (
    <main className="public-page">
      <header className="public-nav">
        <Link className="brand" to="/">sahayi<span>.</span></Link>
        <nav aria-label="Main navigation">
          <a href="#how-it-works">How it works</a>
          <Link to="/login">Sign in</Link>
          <Link className="button button-primary" to="/register">Create account</Link>
        </nav>
      </header>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">Good work, close to home</span>
          <h1>Local work.<br /><span>Real connection.</span></h1>
          <p>Sahayi brings people who need a hand together with people ready to help in their community.</p>
          <div className="button-row">
            <Link className="button button-primary" to="/register">Get started</Link>
            <Link className="button button-secondary" to="/login">I have an account</Link>
          </div>
          <small>One account can work as a Job Poster, an Employee, or both.</small>
        </div>
        <div className="hero-card" aria-label="Sahayi community illustration">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="hero-mark">s</div>
          <div className="floating-note note-top"><span className="note-dot" /> A job nearby</div>
          <div className="floating-note note-bottom"><span className="note-check">✓</span> A good day’s work</div>
        </div>
      </section>
      <section className="how-section" id="how-it-works">
        <div className="section-heading">
          <span className="eyebrow">Simple by design</span>
          <h2>Work works better together.</h2>
        </div>
        <div className="feature-grid">
          <article className="feature-card"><span className="feature-number">01</span><h3>Post what you need</h3><p>Share a clear description, location, and schedule. You stay in control of your job.</p></article>
          <article className="feature-card"><span className="feature-number">02</span><h3>Find a local match</h3><p>Employees discover opportunities by category, date, and distance.</p></article>
          <article className="feature-card"><span className="feature-number">03</span><h3>Get it done together</h3><p>Coordinate accepted work and confirm completion in one place.</p></article>
        </div>
        <div className="role-panels">
          <article><span className="role-icon">P</span><h3>For Job Posters</h3><p>Publish one-time or recurring jobs, manage each occurrence, and see accepted employees.</p><Link to="/register">Post a job <span aria-hidden="true">→</span></Link></article>
          <article><span className="role-icon role-icon-green">E</span><h3>For Employees</h3><p>Find nearby work, choose individual occurrences, and keep track of accepted assignments.</p><Link to="/register">Find local work <span aria-hidden="true">→</span></Link></article>
        </div>
      </section>
      <footer className="public-footer"><Link className="brand" to="/">sahayi<span>.</span></Link><span>Local opportunity, built on trust.</span><Link to="/login">Sign in</Link></footer>
    </main>
  );
}

export function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const destination = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await signIn(identifier.trim(), password);
      navigate(destination?.startsWith('/app/') ? destination : '/app', { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame title="Welcome back" description="Sign in to pick up where you left off.">
      <form className="form-stack" onSubmit={submit}>
        {error && <Alert>{error}</Alert>}
        <label>Email or mobile number<input autoComplete="username" value={identifier} onChange={(event) => setIdentifier(event.target.value)} required /></label>
        <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
        <div className="form-meta"><Link to="/forgot-password">Forgot password?</Link></div>
        <button className="button button-primary button-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <p className="auth-switch">New to Sahayi? <Link to="/register">Create an account</Link></p>
    </AuthFrame>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoriesError, setCategoriesError] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [placeName, setPlaceName] = useState('');
  const [roles, setRoles] = useState<AccountRole[]>(['JOB_POSTER']);
  const [activeRole, setActiveRole] = useState<AccountRole>('JOB_POSTER');
  const [categorySlugs, setCategorySlugs] = useState<string[]>([]);
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    jobsApi.categories().then((items) => {
      if (active) setCategories(items);
    }).catch((reason: unknown) => {
      if (active) setCategoriesError(reason instanceof Error ? reason.message : 'Categories could not be loaded.');
    });
    return () => { active = false; };
  }, []);

  function toggleRole(role: AccountRole) {
    const nextRoles = roles.includes(role)
      ? roles.filter((item) => item !== role)
      : [...roles, role];
    if (nextRoles.length === 0) return;
    setRoles(nextRoles);
    if (!nextRoles.includes(activeRole)) setActiveRole(nextRoles[0]);
  }

  function toggleCategory(slug: string) {
    setCategorySlugs((current) => current.includes(slug)
      ? current.filter((value) => value !== slug)
      : [...current, slug]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        fullName,
        email,
        mobileNumber,
        password,
        roles,
        activeRole,
        placeName: placeName || undefined,
      };
      if (roles.includes('EMPLOYEE')) {
        body.location = { latitude: Number(latitude), longitude: Number(longitude) };
        body.categorySlugs = categorySlugs;
      }
      await authApi.register(body);
      navigate('/verify-email', { state: { email } });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Account creation failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame title="Create your Sahayi account" description="Choose one role or bring both sides of your work together.">
      <form className="form-stack" onSubmit={submit}>
        {error && <Alert>{error}</Alert>}
        <label>Full name<input autoComplete="name" maxLength={120} value={fullName} onChange={(event) => setFullName(event.target.value)} required /></label>
        <div className="form-grid">
          <label>Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
          <label>Mobile number<input type="tel" autoComplete="tel" placeholder="+1 555 123 4567" value={mobileNumber} onChange={(event) => setMobileNumber(event.target.value)} required /></label>
        </div>
        <label>Password <span className="field-hint">At least 12 characters</span><input type="password" autoComplete="new-password" minLength={12} value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
        <fieldset className="role-select">
          <legend>I want to join as</legend>
          <label className="check-card"><input type="checkbox" checked={roles.includes('JOB_POSTER')} onChange={() => toggleRole('JOB_POSTER')} /><span><b>Job Poster</b><small>Post and manage local work</small></span></label>
          <label className="check-card"><input type="checkbox" checked={roles.includes('EMPLOYEE')} onChange={() => toggleRole('EMPLOYEE')} /><span><b>Employee</b><small>Discover and accept jobs</small></span></label>
        </fieldset>
        {roles.length > 1 && <label>Start in this role<select value={activeRole} onChange={(event) => setActiveRole(event.target.value as AccountRole)}><option value="JOB_POSTER">Job Poster</option><option value="EMPLOYEE">Employee</option></select></label>}
        {roles.includes('EMPLOYEE') && (
          <section className="form-section">
            <h3>Employee profile</h3>
            <p className="muted">Your coordinates and categories help the API find nearby work. They are private profile data.</p>
            <label>General area name<input maxLength={160} value={placeName} onChange={(event) => setPlaceName(event.target.value)} /></label>
            <div className="form-grid">
              <label>Latitude<input type="number" step="any" min="-90" max="90" value={latitude} onChange={(event) => setLatitude(event.target.value)} required /></label>
              <label>Longitude<input type="number" step="any" min="-180" max="180" value={longitude} onChange={(event) => setLongitude(event.target.value)} required /></label>
            </div>
            <p className="field-hint">Enter coordinates for your service area. The API does not provide a map or address lookup.</p>
            {categoriesError && <Alert>{categoriesError}</Alert>}
            <fieldset className="category-select">
              <legend>Work categories <span className="field-hint">Choose 1–20</span></legend>
              {categories.map((category) => (
                <label key={category.id} className="check-option">
                  <input type="checkbox" checked={categorySlugs.includes(category.id)} onChange={() => toggleCategory(category.id)} />
                  {category.name}
                </label>
              ))}
              {categories.length === 0 && !categoriesError && <p className="muted">Loading active categories…</p>}
            </fieldset>
          </section>
        )}
        <button className="button button-primary button-full" disabled={busy || (roles.includes('EMPLOYEE') && (!categories.length || categorySlugs.length === 0))}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <p className="auth-switch">Already registered? <Link to="/login">Sign in</Link></p>
    </AuthFrame>
  );
}

export function VerifyEmailPage() {
  const location = useLocation();
  const [search] = useSearchParams();
  const token = search.get('token') || '';
  const suggestedEmail = (location.state as { email?: string } | null)?.email || '';
  const [email, setEmail] = useState(suggestedEmail);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (token) window.history.replaceState(null, '', '/verify-email');
  }, [token]);

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await authApi.verifyEmail(token);
      setMessage(response.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Email verification failed.');
    } finally {
      setBusy(false);
    }
  }

  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await authApi.resendVerification(email);
      setMessage(response.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The verification email could not be sent.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame title={token ? 'Verify your email' : 'Check your email'} description={token ? 'Confirm your address to activate your account.' : 'Use the link in your inbox, or request a new one.'}>
      {error && <Alert>{error}</Alert>}
      {message && <Alert kind="success">{message}</Alert>}
      {token ? (
        <form className="form-stack" onSubmit={verify}>
          <button className="button button-primary button-full" disabled={busy || Boolean(message)}>{busy ? 'Verifying…' : 'Verify email address'}</button>
        </form>
      ) : (
        <form className="form-stack" onSubmit={resend}>
          <label>Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
          <button className="button button-primary button-full" disabled={busy}>{busy ? 'Sending…' : 'Resend verification email'}</button>
        </form>
      )}
      <p className="auth-switch"><Link to="/login">Return to sign in</Link></p>
    </AuthFrame>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const response = await authApi.requestPasswordReset(email);
      setMessage(response.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The request could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame title="Reset your password" description="We’ll send a reset link if the account is eligible.">
      {error && <Alert>{error}</Alert>}
      {message && <Alert kind="success">{message}</Alert>}
      <form className="form-stack" onSubmit={submit}>
        <label>Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
        <button className="button button-primary button-full" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
      </form>
      <p className="auth-switch"><Link to="/login">Return to sign in</Link></p>
    </AuthFrame>
  );
}

export function ResetPasswordPage() {
  const [search] = useSearchParams();
  const token = search.get('token') || '';
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (token) window.history.replaceState(null, '', '/reset-password');
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const response = await authApi.resetPassword({ token, password });
      setMessage(response.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Password reset failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame title="Choose a new password" description="Use at least 12 characters for your new password.">
      {error && <Alert>{error}</Alert>}
      {message && <Alert kind="success">{message} <Link to="/login">Sign in</Link></Alert>}
      {!token && <Alert>The reset link is missing its token. Request another link from the password reset page.</Alert>}
      {token && !message && <form className="form-stack" onSubmit={submit}>
        <label>New password<input type="password" autoComplete="new-password" minLength={12} value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
        <button className="button button-primary button-full" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
      </form>}
      <p className="auth-switch"><Link to="/forgot-password">Request another reset link</Link></p>
    </AuthFrame>
  );
}

function AuthFrame({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="auth-page">
      <Link className="brand auth-brand" to="/">sahayi<span>.</span></Link>
      <section className="auth-card">
        <Link className="back-link" to="/">← Back to Sahayi</Link>
        <h1>{title}</h1>
        <p className="muted">{description}</p>
        {children}
      </section>
      <span className="auth-footnote">Local opportunity, built on trust.</span>
    </main>
  );
}
