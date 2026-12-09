import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthError } from '../src/auth/errors.js';
import { createJobsService } from '../src/jobs/service.js';
import { generateScheduleTimes, localDateTimeToUtc } from '../src/jobs/occurrences.js';
import {
  validateCreateJob,
  validateDiscoveryQuery,
  validateJobId,
  validateJobPatch
} from '../src/jobs/validation.js';

const now = new Date('2027-01-01T00:00:00.000Z');

test('one-time job validation requires explicit timezone, valid coordinates, and future times', () => {
  const job = validateCreateJob({
    title: 'Clean an office',
    categoryId: 'cleaner',
    description: 'Clean the office floors and windows.',
    requiredEmployees: 2,
    location: { latitude: 40.7, longitude: -74 },
    address: '10 Example Street',
    areaName: 'Central district',
    jobType: 'one_time',
    startAt: '2027-01-02T09:00:00-05:00',
    endAt: '2027-01-02T12:00:00-05:00'
  }, { maxEmployees: 10 });
  assert.equal(job.oneTime.startAt.toISOString(), '2027-01-02T14:00:00.000Z');
  assert.equal(job.categorySlug, 'cleaner');

  assert.throws(() => validateCreateJob({
    title: 'Clean',
    categoryId: 'cleaner',
    description: 'Clean an office.',
    requiredEmployees: 2,
    location: { latitude: 91, longitude: 0 },
    address: '10 Example Street',
    jobType: 'one_time',
    startAt: '2027-01-02T09:00:00Z',
    endAt: '2027-01-02T12:00:00Z'
  }, { maxEmployees: 10 }), /valid latitude and longitude/);
  assert.throws(() => validateCreateJob({
    title: 'Clean',
    categoryId: 'cleaner',
    description: 'Clean an office.',
    requiredEmployees: 1,
    location: { latitude: 40.7, longitude: -74 },
    address: '10 Example Street',
    areaName: '10 example street',
    jobType: 'one_time',
    startAt: '2027-01-02T09:00:00Z',
    endAt: '2027-01-02T12:00:00Z'
  }, { maxEmployees: 10 }), /general area/);
  assert.throws(() => validateCreateJob(null), /Job request must be an object/);
});

test('job validation bounds worker count and recurrence settings', () => {
  assert.throws(() => validateCreateJob({
    title: 'Clean',
    categoryId: 'cleaner',
    description: 'Clean an office.',
    requiredEmployees: 11,
    location: { latitude: 0, longitude: 0 },
    address: '10 Example Street',
    jobType: 'one_time',
    startAt: '2027-01-02T09:00:00Z',
    endAt: '2027-01-02T12:00:00Z'
  }, { maxEmployees: 10 }), /requiredEmployees must be between/);

  assert.throws(() => validateCreateJob({
    title: 'Weekly cleaner',
    categoryId: 'cleaner',
    description: 'Clean an office each week.',
    requiredEmployees: 1,
    location: { latitude: 0, longitude: 0 },
    address: '10 Example Street',
    jobType: 'periodic',
    recurrence: {
      frequency: 'weekly',
      startsOn: '2027-01-02',
      startTime: '09:00',
      endTime: '08:00',
      timeZone: 'UTC',
      daysOfWeek: [1]
    }
  }), /endTime must be after/);
});

test('job updates allow only safe fields and explicit supported statuses', () => {
  assert.deepEqual(validateJobPatch({ title: 'Revised title', status: 'PAUSED' }), {
    title: 'Revised title',
    status: 'paused'
  });
  assert.throws(() => validateJobPatch({ requiredEmployees: 20 }), /unsupported fields/);
  assert.throws(() => validateJobPatch({ status: 'CANCELLED' }), /PUBLISHED or PAUSED/);
  assert.throws(() => validateJobPatch(null), /Job update must be an object/);
  assert.throws(() => validateJobId('not-a-uuid'), /must be a UUID/);
});

test('discovery query validates supported radii, date, and pagination', () => {
  assert.deepEqual(validateDiscoveryQuery({
    radiusKm: '20',
    categoryId: 'ac-technician',
    date: '2027-03-14',
    page: '2',
    limit: '10'
  }), {
    radiusKm: 20,
    categoryId: 'ac-technician',
    date: '2027-03-14',
    page: 2,
    limit: 10,
    offset: 10
  });
  assert.throws(() => validateDiscoveryQuery({ radiusKm: '7' }), /radiusKm must be/);
});

test('recurrences preserve local wall-clock time through daylight-saving changes', () => {
  const result = generateScheduleTimes({
    frequency: 'daily',
    interval_count: 1,
    starts_on: '2027-03-13',
    ends_on: '2027-03-15',
    start_time: '09:00:00',
    end_time: '10:00:00',
    time_zone: 'America/New_York',
    days_of_week: []
  }, { now, horizonDays: 90 });
  assert.equal(result.occurrences.length, 3);
  assert.deepEqual(
    result.occurrences.map(({ start }) => start.toISOString()),
    [
      '2027-03-13T14:00:00.000Z',
      '2027-03-14T13:00:00.000Z',
      '2027-03-15T13:00:00.000Z'
    ]
  );
});

test('nonexistent daylight-saving local times are reported and ambiguous times resolve consistently', () => {
  const result = generateScheduleTimes({
    frequency: 'daily',
    interval_count: 1,
    starts_on: '2027-03-14',
    ends_on: '2027-03-14',
    start_time: '02:30:00',
    end_time: '03:30:00',
    time_zone: 'America/New_York',
    days_of_week: []
  }, { now, horizonDays: 90 });
  assert.equal(result.occurrences.length, 0);
  assert.deepEqual(result.failures, [{
    date: '2027-03-14',
    reason: 'nonexistent_local_time'
  }]);

  assert.equal(
    localDateTimeToUtc('2027-11-07', '01:30', 'America/New_York').toISOString(),
    '2027-11-07T05:30:00.000Z'
  );
});

test('monthly recurrence skips dates not present in the month', () => {
  const result = generateScheduleTimes({
    frequency: 'monthly',
    interval_count: 1,
    starts_on: '2027-01-31',
    ends_on: '2027-04-30',
    start_time: '09:00:00',
    end_time: '10:00:00',
    time_zone: 'UTC',
    days_of_week: []
  }, { now, horizonDays: 120 });
  assert.deepEqual(result.occurrences.map(({ date }) => date), [
    '2027-01-31',
    '2027-03-31'
  ]);
});

test('weekly recurrence supports interval weeks and selected weekdays', () => {
  const result = generateScheduleTimes({
    frequency: 'weekly',
    interval_count: 2,
    starts_on: '2027-01-03',
    ends_on: '2027-01-25',
    start_time: '09:00:00',
    end_time: '10:00:00',
    time_zone: 'UTC',
    days_of_week: [1, 3]
  }, { now, horizonDays: 30 });
  assert.deepEqual(result.occurrences.map(({ date }) => date), [
    '2027-01-04',
    '2027-01-06',
    '2027-01-18',
    '2027-01-20'
  ]);
});

test('available job responses are shaped without exact address or coordinates', async () => {
  let statement = '';
  const service = createJobsService({
    repository: {
      async query(sql) {
        statement = sql;
        return {
          rows: [{
            occurrence_id: 'occurrence-id',
            job_id: 'job-id',
            title: 'Cleaner',
            description: 'Clean a shared office.',
            category_slug: 'cleaner',
            category_name: 'Cleaner',
            area_name: 'Central district',
            scheduled_start: new Date('2027-01-02T14:00:00Z'),
            scheduled_end: new Date('2027-01-02T16:00:00Z'),
            required_employees: 2,
            accepted_employees: '1',
            available_positions: '1',
            distance_km: '4.3',
            job_type: 'one_time',
            time_zone: null
          }]
        };
      }
    },
    config: { maxEmployees: 100, occurrenceHorizonDays: 90, generationBatchSize: 100 }
  });

  const result = await service.getAvailableJobs('employee-id', { radiusKm: '5' });
  const serialized = JSON.stringify(result);
  assert.match(statement, /find_nearby_job_occurrences/);
  assert.match(statement, /NOT EXISTS/);
  assert.equal(serialized.includes('address'), false);
  assert.equal(serialized.includes('latitude'), false);
  assert.equal(serialized.includes('longitude'), false);
  assert.equal(result.jobs[0].availablePositions, 1);
});

test('unaccepted employees receive only public job details', async () => {
  const job = {
    id: '00000000-0000-4000-8000-000000000001',
    poster_user_id: '00000000-0000-4000-8000-000000000002',
    category_slug: 'cleaner',
    category_name: 'Cleaner',
    title: 'Office cleaning',
    description: 'Clean a shared office.',
    area_name: 'Central district',
    required_employees: 2,
    job_type: 'one_time',
    status: 'published',
    created_at: new Date('2027-01-01T00:00:00Z')
  };
  const repository = {
    async query(sql) {
      if (sql.includes('SELECT j.id, j.poster_user_id, j.category_slug')) {
        return { rows: [job] };
      }
      if (sql.includes('SELECT id, poster_user_id, status')) {
        return { rows: [{ id: job.id, poster_user_id: job.poster_user_id, status: 'published' }] };
      }
      if (sql.includes('SELECT jo.id, jo.scheduled_start')) return { rows: [] };
      if (sql.includes('AS assigned')) return { rows: [{ assigned: false }] };
      throw new Error('Unexpected public-detail query');
    }
  };
  const service = createJobsService({
    repository,
    config: { maxEmployees: 100, occurrenceHorizonDays: 90, generationBatchSize: 100 }
  });
  const result = await service.getJobDetails(
    '00000000-0000-4000-8000-000000000003',
    ['employee'],
    job.id
  );
  assert.equal(Object.hasOwn(result, 'address'), false);
  assert.equal(Object.hasOwn(result, 'posterContact'), false);
  assert.equal(JSON.stringify(result).includes('Private Test Street'), false);
});

test('job history is scoped to the authenticated poster', async () => {
  const statements = [];
  const service = createJobsService({
    repository: {
      async query(sql) {
        statements.push(sql);
        if (sql.includes('FROM jobs WHERE id = $1 AND poster_user_id = $2')) {
          return { rows: [{ '?column?': 1 }] };
        }
        if (sql.includes('FROM job_history AS h')) return { rows: [] };
        if (sql.includes('FROM job_history WHERE job_id')) return { rows: [{ count: '0' }] };
        throw new Error('Unexpected ownership query');
      }
    },
    config: { maxEmployees: 100, occurrenceHorizonDays: 90, generationBatchSize: 100 }
  });
  await service.getMyJobHistory(
    '00000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000001',
    {}
  );
  assert.match(statements[0], /poster_user_id = \$2/);
});

test('unavailable employee location is reported as a validation error', async () => {
  const service = createJobsService({
    repository: {
      async query() {
        const error = new Error('Employee location is required');
        error.code = '23514';
        throw error;
      }
    },
    config: { maxEmployees: 100, occurrenceHorizonDays: 90, generationBatchSize: 100 }
  });
  await assert.rejects(
    service.getAvailableJobs('employee-id', {}),
    (error) => error instanceof AuthError && error.status === 422
  );
});
