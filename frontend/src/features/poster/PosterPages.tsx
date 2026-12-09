import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, EmptyState, Loading, PageTitle } from '../../components/Feedback';
import { jobsApi } from '../../services/endpoints';
import type { Category, CompletionStatus, JobDetails, JobSummary } from '../../types/api';

function dateTime(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

export function PosterDashboardPage() {
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    jobsApi.posted(1, 6).then((response) => {
      if (!active) return;
      setJobs(response.jobs);
      setTotal(response.total);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Your jobs could not be loaded.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  return (
    <>
      <PageTitle eyebrow="Job Poster workspace" title="Good work starts here">
        <Link className="button button-primary" to="/app/poster/jobs/new">＋ Post a job</Link>
      </PageTitle>
      <section className="welcome-strip">
        <div><span className="eyebrow">YOUR SAHAYI SPACE</span><h2>Bring your next job to life.</h2><p>Post a one-time job or set up a recurring schedule. You remain in control of every occurrence.</p></div>
        <Link className="button button-light" to="/app/poster/jobs/new">Create a job <span aria-hidden="true">→</span></Link>
      </section>
      <div className="metric-grid">
        <article className="metric-card"><span className="metric-icon">▤</span><span className="metric-label">Jobs posted</span><b>{loading ? '—' : total}</b><small>Total reported by your account</small></article>
        <article className="metric-card metric-card-accent"><span className="metric-icon">◎</span><span className="metric-label">Workspace</span><b>Local</b><small>Connect with people nearby</small></article>
      </div>
      <PageTitle title="Recent jobs"><Link className="text-link" to="/app/poster/jobs">View all jobs →</Link></PageTitle>
      {error && <Alert>{error}</Alert>}
      {loading ? <Loading label="Loading your jobs" /> : jobs.length === 0
        ? <EmptyState title="Your first job starts here">Create a clear post and local employees can discover it.</EmptyState>
        : <JobList jobs={jobs} />}
    </>
  );
}

export function PosterJobsPage() {
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    jobsApi.posted(page, limit).then((response) => {
      if (!active) return;
      setJobs(response.jobs);
      setTotal(response.total);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Your jobs could not be loaded.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [page, limit]);

  return (
    <>
      <PageTitle eyebrow="Job Poster workspace" title="My jobs">
        <Link className="button button-primary" to="/app/poster/jobs/new">＋ Post a job</Link>
      </PageTitle>
      {error && <Alert>{error}</Alert>}
      {loading ? <Loading label="Loading your jobs" /> : jobs.length === 0
        ? <EmptyState title="No jobs yet">Your posts and their current status will appear here.</EmptyState>
        : <JobList jobs={jobs} />}
      {total > limit && (
        <div className="pagination">
          <button className="button button-secondary" disabled={page === 1 || loading} onClick={() => setPage((value) => value - 1)}>Previous</button>
          <span>Page {page} · {total} jobs</span>
          <button className="button button-secondary" disabled={page * limit >= total || loading} onClick={() => setPage((value) => value + 1)}>Next</button>
          <label className="page-size">Rows<select value={limit} onChange={(event) => { setLimit(Number(event.target.value)); setPage(1); }}><option value={10}>10</option><option value={20}>20</option><option value={50}>50</option><option value={100}>100</option></select></label>
        </div>
      )}
    </>
  );
}

function JobList({ jobs }: { jobs: JobSummary[] }) {
  return (
    <div className="job-list">
      {jobs.map((job) => (
        <Link className="job-list-card" key={job.id} to={`/app/poster/jobs/${job.id}`}>
          <span className="job-list-mark">{job.category.name.slice(0, 1).toUpperCase()}</span>
          <span className="job-list-main"><b>{job.title}</b><small>{job.category.name} · {job.jobType.replace('_', ' ')}</small></span>
          <span className={`status-pill status-${job.status.toLowerCase()}`}>{job.status}</span>
          <span className="job-list-date">{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(job.createdAt))}</span>
          <span className="chevron" aria-hidden="true">→</span>
        </Link>
      ))}
    </div>
  );
}

export function PosterJobCreatePage() {
  const navigate = useNavigate();
  const localTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryError, setCategoryError] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [requiredEmployees, setRequiredEmployees] = useState('1');
  const [address, setAddress] = useState('');
  const [areaName, setAreaName] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [jobType, setJobType] = useState<'one_time' | 'daily' | 'periodic'>('one_time');
  const [startAt, setStartAt] = useState('');
  const [duration, setDuration] = useState('60');
  const [frequency, setFrequency] = useState<'weekly' | 'monthly'>('weekly');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [intervalCount, setIntervalCount] = useState('1');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([new Date().getDay()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    jobsApi.categories().then((items) => {
      if (active) {
        setCategories(items);
        setCategoryId(items[0]?.id || '');
      }
    }).catch((reason: unknown) => {
      if (active) setCategoryError(reason instanceof Error ? reason.message : 'Categories could not be loaded.');
    });
    return () => { active = false; };
  }, []);

  function toggleDay(day: number) {
    setDaysOfWeek((current) => current.includes(day)
      ? current.filter((value) => value !== day)
      : [...current, day].sort((a, b) => a - b));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const request = {
        title,
        categoryId,
        description,
        requiredEmployees: Number(requiredEmployees),
        location: { latitude: Number(latitude), longitude: Number(longitude) },
        address,
        areaName: areaName || undefined,
        jobType,
        ...(jobType === 'one_time'
          ? {
            startAt: new Date(startAt).toISOString(),
            endAt: new Date(new Date(startAt).getTime() + Number(duration) * 60_000).toISOString(),
          }
          : {
            recurrence: {
              frequency: jobType === 'daily' ? 'daily' as const : frequency,
              intervalCount: Number(intervalCount),
              startsOn,
              endsOn: endsOn || null,
              startTime,
              endTime,
              timeZone: localTimeZone,
              ...(jobType === 'periodic' && frequency === 'weekly' ? { daysOfWeek } : {}),
            },
          }),
      };
      const result = await jobsApi.create(request);
      navigate(`/app/poster/jobs/${result.jobId}`, { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The job could not be created.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageTitle eyebrow="Job Poster workspace" title="Post a job"><Link className="text-link" to="/app/poster/jobs">← My jobs</Link></PageTitle>
      <form className="card form-stack form-card" onSubmit={submit}>
        {error && <Alert>{error}</Alert>}
        {categoryError && <Alert>{categoryError}</Alert>}
        <div className="form-section-heading"><span className="step-number">1</span><div><h2>Describe the work</h2><p>Give employees the details they need to decide if it’s a good fit.</p></div></div>
        <label>Job title<input maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Help with garden cleanup" required /></label>
        <label>Category<select value={categoryId} onChange={(event) => setCategoryId(event.target.value)} required disabled={!categories.length}><option value="" disabled>Select a category</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label>
        <label>Description and instructions<textarea maxLength={10000} rows={5} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe the tasks, equipment, and anything else employees should know." required /></label>
        <label>Number of employees<input type="number" min="1" step="1" value={requiredEmployees} onChange={(event) => setRequiredEmployees(event.target.value)} required /></label>

        <div className="form-section-heading"><span className="step-number">2</span><div><h2>Set location</h2><p>The API requires coordinates and a street address. Public discovery shows only your general area.</p></div></div>
        <label>Exact street address<input maxLength={500} autoComplete="street-address" value={address} onChange={(event) => setAddress(event.target.value)} required /></label>
        <label>General area name <span className="field-hint">Shown in public discovery</span><input maxLength={160} value={areaName} onChange={(event) => setAreaName(event.target.value)} placeholder="e.g. North district" /></label>
        <div className="form-grid">
          <label>Latitude<input type="number" step="any" min="-90" max="90" value={latitude} onChange={(event) => setLatitude(event.target.value)} required /></label>
          <label>Longitude<input type="number" step="any" min="-180" max="180" value={longitude} onChange={(event) => setLongitude(event.target.value)} required /></label>
        </div>
        <p className="field-hint">Enter coordinates for the job site. No external map or geocoding service is configured.</p>

        <div className="form-section-heading"><span className="step-number">3</span><div><h2>Choose a schedule</h2><p>Each recurring date is a separate occurrence. Employees accept each occurrence individually.</p></div></div>
        <label>Schedule type<select value={jobType} onChange={(event) => setJobType(event.target.value as typeof jobType)}><option value="one_time">One-time job</option><option value="daily">Daily recurring</option><option value="periodic">Weekly or monthly recurring</option></select></label>
        <p className="field-hint">Schedule times use your device timezone: {localTimeZone}. One-time timestamps are converted to UTC when published.</p>
        {jobType === 'one_time' ? (
          <div className="form-grid">
            <label>Start date and time<input type="datetime-local" value={startAt} onChange={(event) => setStartAt(event.target.value)} required /></label>
            <label>Estimated duration (minutes)<input type="number" min="1" max="1440" step="1" value={duration} onChange={(event) => setDuration(event.target.value)} required /></label>
          </div>
        ) : (
          <>
            {jobType === 'periodic' && <label>Repeat<select value={frequency} onChange={(event) => setFrequency(event.target.value as typeof frequency)}><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>}
            <div className="form-grid">
              <label>Starts on<input type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} required /></label>
              <label>Ends on <span className="field-hint">Optional</span><input type="date" min={startsOn || undefined} value={endsOn} onChange={(event) => setEndsOn(event.target.value)} /></label>
            </div>
            <div className="form-grid">
              <label>Start time<input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} required /></label>
              <label>End time<input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} required /></label>
            </div>
            <label>Repeat every (interval)<input type="number" min="1" max="30" step="1" value={intervalCount} onChange={(event) => setIntervalCount(event.target.value)} required /></label>
            {jobType === 'periodic' && frequency === 'weekly' && (
              <fieldset className="category-select">
                <legend>Days of the week <span className="field-hint">Choose at least one</span></legend>
                <div className="weekday-list">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, index) => <label className="check-option" key={day}><input type="checkbox" checked={daysOfWeek.includes(index)} onChange={() => toggleDay(index)} />{day}</label>)}</div>
              </fieldset>
            )}
          </>
        )}
        <div className="form-submit-row"><span className="muted">Required fields are validated by the API.</span><button className="button button-primary" disabled={busy || !categories.length || (jobType === 'periodic' && frequency === 'weekly' && daysOfWeek.length === 0)}>{busy ? 'Publishing…' : 'Publish job'}</button></div>
      </form>
    </>
  );
}

export function PosterJobDetailsPage() {
  const { jobId = '' } = useParams();
  const [job, setJob] = useState<JobDetails | null>(null);
  const [history, setHistory] = useState<Array<{ id: string; eventType: string; createdAt: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [details, activity] = await Promise.all([
        jobsApi.details(jobId),
        jobsApi.history(jobId),
      ]);
      setJob(details);
      setHistory(activity.events);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The job could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => { void load(); }, [load]);

  async function updateStatus(status: 'PUBLISHED' | 'PAUSED') {
    setBusy(true);
    setActionError('');
    try {
      await jobsApi.update(jobId, { status });
      await load();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'The job could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  async function cancelJob() {
    if (!window.confirm('Cancel this job and its open occurrences? This cannot be undone.')) return;
    setBusy(true);
    setActionError('');
    try {
      await jobsApi.cancel(jobId);
      await load();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'The job could not be cancelled.');
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(body: {
    title: string;
    description: string;
    address: string;
    areaName: string | null;
  }) {
    setBusy(true);
    setActionError('');
    try {
      await jobsApi.update(jobId, body);
      setEditing(false);
      await load();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'The job could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Loading label="Loading job details" />;
  if (error || !job) return <><PageTitle title="Job details" /><Alert>{error || 'Job not found.'}</Alert><Link className="text-link" to="/app/poster/jobs">← Back to jobs</Link></>;

  return (
    <>
      <PageTitle eyebrow={`${job.category.name} · ${job.jobType.replace('_', ' ')}`} title={job.title}>
        <Link className="button button-secondary" to="/app/poster/jobs">← My jobs</Link>
      </PageTitle>
      {actionError && <Alert>{actionError}</Alert>}
      <section className="detail-hero card">
        <div><span className={`status-pill status-${job.status.toLowerCase()}`}>{job.status}</span><p className="detail-location">{job.areaName || 'Area not provided'} · {job.address}</p><p className="muted">Posted {dateTime(job.createdAt)}</p></div>
        <div className="button-row compact-actions">
          {job.status === 'PUBLISHED' && <button className="button button-secondary" disabled={busy} onClick={() => void updateStatus('PAUSED')}>Pause job</button>}
          {job.status === 'PAUSED' && <button className="button button-primary" disabled={busy} onClick={() => void updateStatus('PUBLISHED')}>Publish job</button>}
          {['PUBLISHED', 'PAUSED'].includes(job.status) && <button className="button button-danger-outline" disabled={busy} onClick={() => void cancelJob()}>Cancel job</button>}
          {job.status !== 'CANCELLED' && job.status !== 'COMPLETED' && <button className="text-button" onClick={() => setEditing((value) => !value)}>{editing ? 'Close editor' : 'Edit details'}</button>}
        </div>
      </section>
      {editing && <JobEditForm job={job} busy={busy} onSave={saveEdit} />}
      <section className="detail-grid">
        <article className="card detail-card"><span className="eyebrow">JOB DESCRIPTION</span><h2>About the work</h2><p className="preserve-lines">{job.description}</p><div className="detail-pair"><span>Employees needed</span><b>{job.requiredEmployees}</b></div><div className="detail-pair"><span>Work address</span><b>{job.address}</b></div><div className="detail-pair"><span>General area</span><b>{job.areaName || 'Not provided'}</b></div></article>
        <article className="card detail-card"><span className="eyebrow">ACCEPTED EMPLOYEES</span><h2>People on this job</h2>{job.acceptedEmployees?.length ? <ul className="people-list">{job.acceptedEmployees.map((employee) => <li key={`${employee.email}-${employee.fullName}`}><span className="avatar">{employee.fullName.slice(0, 1).toUpperCase()}</span><span><b>{employee.fullName}</b><small>{employee.email} · {employee.mobileNumber}</small></span></li>)}</ul> : <p className="muted">No accepted employees yet. Contact details appear here after an employee accepts an occurrence.</p>}<p className="field-hint">The API returns these contacts for the job owner, aggregated across this job’s occurrences.</p></article>
      </section>
      <section className="content-section">
        <PageTitle title="Occurrences"><span className="muted">{job.occurrences.length} shown · each occurrence is managed independently</span></PageTitle>
        {job.occurrences.length === 0 ? <EmptyState title="No occurrences">No occurrence details were returned for this job.</EmptyState> : <div className="occurrence-list">{job.occurrences.map((occurrence) => <OccurrenceCard key={occurrence.id} jobId={job.id} occurrence={occurrence} />)}</div>}
      </section>
      <section className="content-section">
        <PageTitle title="Recent activity" />
        {history.length ? <ol className="activity-list">{history.slice(0, 10).map((event) => <li key={event.id}><span className="activity-dot" /><span><b>{event.eventType.replaceAll('_', ' ')}</b><small>{dateTime(event.createdAt)}</small></span></li>)}</ol> : <EmptyState title="No activity recorded">Job activity from the API will appear here.</EmptyState>}
      </section>
    </>
  );
}

function JobEditForm({
  job,
  busy,
  onSave,
}: {
  job: JobDetails;
  busy: boolean;
  onSave: (body: { title: string; description: string; address: string; areaName: string | null }) => Promise<void>;
}) {
  const [title, setTitle] = useState(job.title);
  const [description, setDescription] = useState(job.description);
  const [address, setAddress] = useState(job.address || '');
  const [areaName, setAreaName] = useState(job.areaName || '');
  return (
    <form className="card form-stack edit-form" onSubmit={(event) => {
      event.preventDefault();
      void onSave({ title, description, address, areaName: areaName || null });
    }}>
      <h2>Edit supported job fields</h2>
      <p className="muted">The API does not allow changes to category, coordinates, headcount, schedule, or recurrence after creation.</p>
      <label>Title<input maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
      <label>Description<textarea maxLength={10000} rows={4} value={description} onChange={(event) => setDescription(event.target.value)} required /></label>
      <label>Street address<input maxLength={500} value={address} onChange={(event) => setAddress(event.target.value)} required /></label>
      <label>General area<input maxLength={160} value={areaName} onChange={(event) => setAreaName(event.target.value)} /></label>
      <button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
    </form>
  );
}

function OccurrenceCard({
  jobId,
  occurrence,
}: {
  jobId: string;
  occurrence: JobDetails['occurrences'][number];
}) {
  const [completion, setCompletion] = useState<CompletionStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadCompletion = useCallback(async () => {
    try {
      setCompletion(await jobsApi.completion(jobId, occurrence.id));
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Completion status could not be loaded.');
    }
  }, [jobId, occurrence.id]);

  useEffect(() => { void loadCompletion(); }, [loadCompletion]);

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await jobsApi.confirmCompletion(jobId, occurrence.id);
      await loadCompletion();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Completion could not be confirmed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="occurrence-card">
      <div className="occurrence-date"><span>{new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(new Date(occurrence.scheduledStart))}</span><b>{new Intl.DateTimeFormat(undefined, { day: '2-digit' }).format(new Date(occurrence.scheduledStart))}</b></div>
      <div className="occurrence-main"><b>{dateTime(occurrence.scheduledStart)}</b><small>Ends {dateTime(occurrence.scheduledEnd)} · {occurrence.requiredEmployees} needed</small><span className={`status-pill status-${occurrence.status.toLowerCase()}`}>{occurrence.status} · {occurrence.availablePositions} open</span></div>
      <div className="occurrence-completion">{completion ? <><small>{completion.confirmedEmployees} of {completion.assignedEmployees} employees confirmed</small><small>{completion.posterConfirmed ? 'Poster confirmed' : 'Poster confirmation pending'}</small>{!completion.posterConfirmed && !completion.completed && <button className="button button-secondary button-small" disabled={busy} onClick={() => void confirm()}>{busy ? 'Confirming…' : 'Confirm completion'}</button>}</> : <small>Completion status unavailable</small>}</div>
      {error && <div className="occurrence-error"><Alert>{error}</Alert></div>}
    </article>
  );
}
