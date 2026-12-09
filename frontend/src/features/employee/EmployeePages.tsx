import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { Alert, EmptyState, Loading, PageTitle } from '../../components/Feedback';
import { jobsApi } from '../../services/endpoints';
import type {
  Assignment,
  Category,
  CompletionStatus,
  DiscoveryJob,
  JobDetails,
  OccurrenceDetails,
} from '../../types/api';

const radiusValues = [5, 10, 20, 30] as const;
type Radius = typeof radiusValues[number];

function dateTime(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export function EmployeeDashboardPage({ discover = false }: { discover?: boolean }) {
  if (discover) return <DiscoverWorkPage />;
  return <EmployeeHomePage />;
}

function EmployeeHomePage() {
  const { user, reloadProfile, updateUser } = useAuth();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [availabilityMessage, setAvailabilityMessage] = useState('');

  useEffect(() => {
    let active = true;
    jobsApi.accepted(1, 5).then((response) => {
      if (active) setAssignments(response.assignments);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Your assignments could not be loaded.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  async function toggleAvailability() {
    const next = user?.availabilityStatus === 'available' ? 'unavailable' : 'available';
    setBusy(true);
    setError('');
    setAvailabilityMessage('');
    try {
      await jobsApi.setAvailability(next);
      const refreshed = await reloadProfile();
      updateUser(refreshed);
      setAvailabilityMessage(`You are now ${next} for new job matches.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Availability could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  const upcoming = assignments.filter((assignment) =>
    new Date(assignment.occurrence.scheduledStart).getTime() >= Date.now()
    && assignment.status === 'ACCEPTED');

  return (
    <>
      <PageTitle eyebrow="Employee workspace" title={`Hello, ${user?.fullName.split(' ')[0] || 'there'}`}>
        <Link className="button button-primary" to="/app/employee/available">Find nearby work</Link>
      </PageTitle>
      <section className="welcome-strip welcome-strip-green">
        <div><span className="eyebrow">YOUR AVAILABILITY</span><h2>{user?.availabilityStatus === 'available' ? 'You’re open to new opportunities.' : 'Choose when you’re ready for work.'}</h2><p>Discovery uses your saved service-area location and the radius you select.</p></div>
        <button className="button button-light" disabled={busy} onClick={() => void toggleAvailability()}>{busy ? 'Updating…' : user?.availabilityStatus === 'available' ? 'Set unavailable' : 'Set available'}</button>
      </section>
      {availabilityMessage && <Alert kind="success">{availabilityMessage}</Alert>}
      {error && <Alert>{error}</Alert>}
      <div className="metric-grid">
        <article className="metric-card"><span className="metric-icon">✓</span><span className="metric-label">Upcoming accepted</span><b>{loading ? '—' : upcoming.length}</b><small>Based on your accepted assignments</small></article>
        <article className="metric-card metric-card-accent"><span className="metric-icon">⌕</span><span className="metric-label">Work nearby</span><b>Explore</b><small>Filter by category, date, and distance</small></article>
      </div>
      <PageTitle title="Your next assignments"><Link className="text-link" to="/app/employee/accepted">View all →</Link></PageTitle>
      {loading ? <Loading label="Loading assignments" /> : assignments.length === 0
        ? <EmptyState title="Your next opportunity is out there">Explore nearby jobs and accept the occurrences that work for you.</EmptyState>
        : <AssignmentList assignments={assignments.slice(0, 3)} />}
    </>
  );
}

function DiscoverWorkPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [jobs, setJobs] = useState<DiscoveryJob[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [radiusKm, setRadiusKm] = useState<Radius>(5);
  const [date, setDate] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyOccurrence, setBusyOccurrence] = useState('');
  const [query, setQuery] = useState({ radiusKm: 5 as Radius, categoryId: '', date: '', page: 1 });

  useEffect(() => {
    let active = true;
    jobsApi.categories().then((items) => {
      if (active) setCategories(items);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Categories could not be loaded.');
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    jobsApi.available({
      radiusKm: query.radiusKm,
      categoryId: query.categoryId || undefined,
      date: query.date || undefined,
      page: query.page,
      limit: 10,
    }).then((response) => {
      if (!active) return;
      setJobs(response.jobs);
      setHasMore(response.hasMore);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Nearby jobs could not be loaded.');
    }).finally(() => {
      if (active) {
        setLoading(false);
        setInitialLoading(false);
      }
    });
    return () => { active = false; };
  }, [query]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice('');
    setPage(1);
    setQuery({ radiusKm, categoryId, date, page: 1 });
  }

  async function accept(job: DiscoveryJob) {
    if (busyOccurrence) return;
    setBusyOccurrence(job.occurrenceId);
    setError('');
    setNotice('');
    try {
      const result = await jobsApi.accept(job.id, job.occurrenceId);
      setNotice(`You accepted this occurrence. ${result.availablePositions} position${result.availablePositions === 1 ? '' : 's'} remain.`);
      setQuery((current) => ({ ...current, page }));
    } catch (reason) {
      setError(reason instanceof Error
        ? `${reason.message} Refresh the results to see the latest availability.`
        : 'This occurrence could not be accepted. Refresh the results and try again.');
    } finally {
      setBusyOccurrence('');
    }
  }

  return (
    <>
      <PageTitle eyebrow="Employee workspace" title="Find work nearby"><Link className="text-link" to="/app/employee/dashboard">← Dashboard</Link></PageTitle>
      <form className="filter-bar card" onSubmit={applyFilters}>
        <label>Category<select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}><option value="">All categories</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label>
        <label>Within<select value={radiusKm} onChange={(event) => setRadiusKm(Number(event.target.value) as Radius)}>{radiusValues.map((radius) => <option value={radius} key={radius}>{radius} km</option>)}</select></label>
        <label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <button className="button button-primary" disabled={loading}>Apply filters</button>
      </form>
      {notice && <Alert kind="success">{notice}</Alert>}
      {error && <Alert>{error}</Alert>}
      {loading && initialLoading ? <Loading label="Finding nearby jobs" /> : jobs.length === 0
        ? <EmptyState title={error ? 'We could not load job results' : 'No matches in this search'}>{error ? 'Check your connection or profile location, then try again.' : 'Try a wider radius, another date, or a different category.'}</EmptyState>
        : <div className="discovery-grid">{jobs.map((job) => <article className="discovery-card" key={job.occurrenceId}>
          <div className="discovery-card-top"><span className="category-chip">{job.category.name}</span><span className="distance-chip">{job.distanceKm.toFixed(1)} km away</span></div>
          <h2>{job.title}</h2><p className="discovery-area">{job.areaName || 'Local area'}</p><p className="clamp-text">{job.description}</p>
          <div className="discovery-meta"><span>◷ {dateTime(job.scheduledStart)}</span><span>◉ {job.availablePositions} of {job.requiredEmployees} positions open</span><span>{job.durationMinutes} min · {job.jobType.replace('_', ' ')}</span></div>
          <div className="card-actions"><Link className="text-link" to={`/app/employee/jobs/${job.id}/${job.occurrenceId}`}>View details →</Link><button className="button button-primary button-small" disabled={busyOccurrence === job.occurrenceId || job.availablePositions < 1} onClick={() => void accept(job)}>{busyOccurrence === job.occurrenceId ? 'Accepting…' : 'Accept occurrence'}</button></div>
        </article>)}</div>}
      <div className="pagination">
        <button className="button button-secondary" disabled={page <= 1 || loading} onClick={() => { const next = page - 1; setPage(next); setQuery((current) => ({ ...current, page: next })); }}>Previous</button>
        <span>Page {page}</span>
        <button className="button button-secondary" disabled={!hasMore || loading} onClick={() => { const next = page + 1; setPage(next); setQuery((current) => ({ ...current, page: next })); }}>Next</button>
        <button className="text-button" disabled={loading} onClick={() => setQuery((current) => ({ ...current, page }))}>Refresh results</button>
      </div>
    </>
  );
}

export function EmployeeAcceptedPage() {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    jobsApi.accepted(1, 50).then((response) => {
      if (active) setAssignments(response.assignments);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Assignments could not be loaded.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [refresh]);

  return (
    <>
      <PageTitle eyebrow="Employee workspace" title="My assignments"><button className="text-button" onClick={() => setRefresh((value) => value + 1)}>Refresh</button></PageTitle>
      {error && <Alert>{error}</Alert>}
      {loading ? <Loading label="Loading assignments" /> : assignments.length === 0
        ? <EmptyState title="No accepted assignments yet">Choose an individual occurrence from nearby work to get started.</EmptyState>
        : <div className="assignment-list">{assignments.map((assignment) => <AssignmentCard key={assignment.assignmentId} assignment={assignment} onChanged={() => setRefresh((value) => value + 1)} />)}</div>}
    </>
  );
}

function AssignmentList({ assignments }: { assignments: Assignment[] }) {
  return <div className="assignment-list">{assignments.map((assignment) => <AssignmentCard key={assignment.assignmentId} assignment={assignment} />)}</div>;
}

function AssignmentCard({
  assignment,
  onChanged,
}: {
  assignment: Assignment;
  onChanged?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function withdraw() {
    if (busy || !assignment.withdrawal.eligible) return;
    if (!window.confirm('Withdraw from this occurrence? The Job Poster will be notified.')) return;
    const reason = window.prompt('Optional reason for withdrawing (you can leave this blank).') || '';
    setBusy(true);
    setError('');
    try {
      await jobsApi.withdraw(assignment.job.id, assignment.occurrence.id, reason.trim() || undefined);
      setNotice('You have withdrawn from this occurrence.');
      onChanged?.();
    } catch (reasonValue) {
      setError(reasonValue instanceof Error ? reasonValue.message : 'Withdrawal could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="assignment-card card">
      <div className="assignment-card-head"><span className="category-chip">{assignment.job.category.name}</span><span className={`status-pill status-${assignment.occurrence.status.toLowerCase()}`}>{assignment.occurrence.status}</span></div>
      <h2>{assignment.job.title}</h2>
      <p className="muted">{dateTime(assignment.occurrence.scheduledStart)} · {assignment.job.areaName || 'Area not provided'}</p>
      <p>{assignment.job.description}</p>
      <div className="private-contact"><b>Work address</b><span>{assignment.job.address}</span></div>
      <CompletionPanel jobId={assignment.job.id} occurrenceId={assignment.occurrence.id} />
      {notice && <Alert kind="success">{notice}</Alert>}
      {error && <Alert>{error}</Alert>}
      <div className="card-actions">
        <Link className="text-link" to={`/app/employee/jobs/${assignment.job.id}/${assignment.occurrence.id}`}>Open details →</Link>
        {assignment.status === 'ACCEPTED' && <button className="button button-danger-outline button-small" disabled={!assignment.withdrawal.eligible || busy} onClick={() => void withdraw()}>{busy ? 'Withdrawing…' : assignment.withdrawal.eligible ? 'Withdraw' : 'Withdrawal closed'}</button>}
      </div>
    </article>
  );
}

function CompletionPanel({ jobId, occurrenceId }: { jobId: string; occurrenceId: string }) {
  const [status, setStatus] = useState<CompletionStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setStatus(await jobsApi.completion(jobId, occurrenceId));
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Completion status could not be loaded.');
    }
  }, [jobId, occurrenceId]);

  useEffect(() => { void load(); }, [load]);

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await jobsApi.confirmCompletion(jobId, occurrenceId);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Completion could not be confirmed.');
    } finally {
      setBusy(false);
    }
  }

  if (!status && !error) return <p className="muted">Loading completion status…</p>;
  return (
    <div className="completion-panel">
      {status && <><span><b>Completion</b> · {status.completed ? 'Confirmed by all participants' : `${status.confirmedEmployees} of ${status.assignedEmployees} employees confirmed`}</span>{!status.completed && <button className="button button-secondary button-small" disabled={busy} onClick={() => void confirm()}>{busy ? 'Confirming…' : 'Confirm my completion'}</button>}</>}
      {error && <span className="inline-error">{error}</span>}
    </div>
  );
}

export function EmployeeJobPage() {
  const { jobId = '', occurrenceId } = useParams();
  const navigate = useNavigate();
  const [job, setJob] = useState<JobDetails | null>(null);
  const [occurrence, setOccurrence] = useState<OccurrenceDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      jobsApi.details(jobId),
      occurrenceId ? jobsApi.occurrenceDetails(jobId, occurrenceId) : Promise.resolve(null),
    ]).then(([details, occurrenceDetails]) => {
      if (!active) return;
      setJob(details);
      setOccurrence(occurrenceDetails);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Job details could not be loaded.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [jobId, occurrenceId]);

  async function acceptOccurrence(targetId: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await jobsApi.accept(jobId, targetId);
      setNotice(`Occurrence accepted. ${result.availablePositions} position${result.availablePositions === 1 ? '' : 's'} remain.`);
      if (!occurrenceId) navigate(`/app/employee/jobs/${jobId}/${targetId}`, { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'This occurrence could not be accepted.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Loading label="Loading job details" />;
  if (error || !job) return <><PageTitle title="Job details" /><Alert>{error || 'Job not found.'}</Alert><Link className="text-link" to="/app/employee/available">← Find work</Link></>;

  const selectedOccurrence = occurrenceId
    ? occurrence
    : job.occurrences.find((item) => item.status === 'OPEN' && item.availablePositions > 0);

  return (
    <>
      <PageTitle eyebrow={`${job.category.name} · ${job.jobType.replace('_', ' ')}`} title={job.title}>
        <Link className="text-link" to="/app/employee/available">← Find work</Link>
      </PageTitle>
      {notice && <Alert kind="success">{notice}</Alert>}
      <section className="card employee-job-card">
        <span className={`status-pill status-${(selectedOccurrence?.status || job.status).toLowerCase()}`}>{selectedOccurrence?.status || job.status}</span>
        <p className="discovery-area">{job.areaName || 'Local area'}</p>
        <p className="preserve-lines">{job.description}</p>
        {selectedOccurrence && <div className="occurrence-summary"><b>{dateTime(selectedOccurrence.scheduledStart)}</b><span>{selectedOccurrence.availablePositions} positions open of {selectedOccurrence.requiredEmployees}</span></div>}
        {occurrence?.address && <div className="private-contact"><b>Work address</b><span>{occurrence.address}</span></div>}
        {occurrence?.posterContact && <div className="private-contact"><b>Job Poster contact</b><span>{occurrence.posterContact.fullName} · {occurrence.posterContact.email} · {occurrence.posterContact.mobileNumber}</span></div>}
        {job.occurrences.length > 1 && <div className="occurrence-picker"><h3>Choose an occurrence</h3>{job.occurrences.map((item) => <Link className={`occurrence-choice ${item.id === selectedOccurrence?.id ? 'occurrence-choice-active' : ''}`} key={item.id} to={`/app/employee/jobs/${job.id}/${item.id}`}><span>{dateTime(item.scheduledStart)}</span><span>{item.status} · {item.availablePositions} open</span></Link>)}</div>}
        {selectedOccurrence && selectedOccurrence.availablePositions > 0 && selectedOccurrence.status === 'OPEN' && <button className="button button-primary" disabled={busy} onClick={() => void acceptOccurrence(selectedOccurrence.id)}>{busy ? 'Accepting…' : 'Accept this occurrence'}</button>}
        {selectedOccurrence?.status === 'FILLED' && <p className="muted">This occurrence is full. Check back for other dates.</p>}
      </section>
    </>
  );
}
