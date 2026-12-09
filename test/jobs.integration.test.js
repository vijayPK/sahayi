import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createJobsRepository } from '../src/jobs/repository.js';
import { createJobsService } from '../src/jobs/service.js';

const enabled = process.env.RUN_JOB_INTEGRATION_TESTS === 'true'
  && Boolean(process.env.TEST_DATABASE_URL);

if (!enabled) {
  console.warn(
    'Job database tests not run: opt in with RUN_JOB_INTEGRATION_TESTS=true and a disposable loopback TEST_DATABASE_URL after applying migrations 001-005.'
  );
}

let connectionString;
if (enabled) {
  const parsed = new URL(process.env.TEST_DATABASE_URL);
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname)) {
    throw new Error('Job integration tests only allow a loopback test database host');
  }
  if (process.env.TEST_DATABASE_URL === process.env.DATABASE_URL) {
    throw new Error('Job integration database must differ from DATABASE_URL');
  }
  connectionString = process.env.TEST_DATABASE_URL;
}

const { Pool } = pg;

test('job functions preserve capacity, withdrawal cutoff, completion, and occurrence idempotency', {
  skip: !enabled && 'Opt in with a disposable loopback TEST_DATABASE_URL and migrations 001-005'
}, async () => {
  const database = new Pool({
    connectionString,
    ssl: false,
    max: 12,
    connectionTimeoutMillis: 3000
  });
  const fixtureId = randomUUID();
  const jobIds = [];
  const userIds = [];
  let categorySlug;

  async function addUser({ role, employee = false, number }) {
    const userId = randomUUID();
    const email = `${userId}@example.invalid`;
    const mobile = `+1555${userId.replace(/\D/g, '').slice(0, 10)}`;
    await database.query(
      `INSERT INTO users (
         id, full_name, email, mobile_number, password_hash, email_verified
       )
       VALUES ($1, $2, $3, $4, 'integration-test-hash', TRUE)`,
      [userId, `Integration ${number}`, email, mobile]
    );
    await database.query(
      `INSERT INTO user_roles (user_id, role_id)
       SELECT $1, id FROM roles WHERE name = $2`,
      [userId, role]
    );
    if (employee) {
      await database.query(
        `INSERT INTO employee_profiles (user_id, location, availability_status)
         VALUES (
           $1,
           ST_SetSRID(ST_MakePoint(-73.98, 40.75), 4326)::geography,
           'available'
         )`,
        [userId]
      );
      await database.query(
        'INSERT INTO employee_categories (employee_user_id, category_slug) VALUES ($1, $2)',
        [userId, categorySlug]
      );
    }
    userIds.push(userId);
    return userId;
  }

  async function addJob(posterId, { title, jobType = 'one_time', required = 1 }) {
    const jobId = randomUUID();
    await database.query(
      `INSERT INTO jobs (
         id, poster_user_id, category_slug, title, description,
         address, area_name, location, required_employees, job_type, status
       )
       VALUES (
         $1, $2, $3, $4, 'Integration fixture job description',
         '10 Private Test Street', 'Test district',
         ST_SetSRID(ST_MakePoint(-73.98, 40.75), 4326)::geography,
         $5, $6, 'draft'
       )`,
      [jobId, posterId, categorySlug, title, required, jobType]
    );
    jobIds.push(jobId);
    return jobId;
  }

  try {
    const prerequisites = await database.query(`
      SELECT
        to_regprocedure('accept_job_occurrence(uuid,uuid)') IS NOT NULL AS accept_fn,
        to_regprocedure('withdraw_job_assignment(uuid,uuid)') IS NOT NULL AS withdraw_fn,
        to_regprocedure('confirm_job_completion(uuid,uuid,text)') IS NOT NULL AS confirm_fn,
        to_regprocedure('find_nearby_job_occurrences(uuid,integer)') IS NOT NULL AS discover_fn,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'job_assignments'
            AND column_name = 'withdrawal_reason'
        ) AS withdrawal_reason,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'job_schedules'
            AND column_name = 'last_generated_at'
        ) AS scheduler_cursor
    `);
    assert.deepEqual(prerequisites.rows[0], {
      accept_fn: true,
      withdraw_fn: true,
      confirm_fn: true,
      discover_fn: true,
      withdrawal_reason: true,
      scheduler_cursor: true
    }, 'Apply migrations 001-005 to the disposable test database before running job integration tests');

    categorySlug = `test-${fixtureId.replaceAll('-', '').slice(0, 18)}`;
    await database.query(
      'INSERT INTO job_categories (slug, name) VALUES ($1, $2)',
      [categorySlug, `Integration ${fixtureId}`]
    );
    const posterId = await addUser({ role: 'job_poster', number: 0 });
    const employees = [];
    for (let index = 1; index <= 10; index += 1) {
      employees.push(await addUser({
        role: 'employee',
        employee: true,
        number: index
      }));
    }

    const capacityJobId = await addJob(posterId, {
      title: 'Concurrency fixture',
      required: 3
    });
    const capacityOccurrenceId = randomUUID();
    await database.query(
      `INSERT INTO job_occurrences (
         id, job_id, scheduled_start, scheduled_end, required_employees
       )
       VALUES ($1, $2, NOW() + INTERVAL '3 days', NOW() + INTERVAL '3 days 1 hour', 3)`,
      [capacityOccurrenceId, capacityJobId]
    );
    await database.query("UPDATE jobs SET status = 'published' WHERE id = $1", [capacityJobId]);

    const results = await Promise.all(employees.map(async (employeeId) => {
      try {
        await database.query(
          'SELECT accept_job_occurrence($1, $2)',
          [capacityOccurrenceId, employeeId]
        );
        return { accepted: true };
      } catch (error) {
        if (['23514', '23505'].includes(error.code)) return { accepted: false };
        throw error;
      }
    }));
    assert.equal(results.filter(({ accepted }) => accepted).length, 3);
    const assignments = await database.query(
      `SELECT employee_user_id FROM job_assignments
       WHERE occurrence_id = $1 AND status = 'accepted'`,
      [capacityOccurrenceId]
    );
    assert.equal(assignments.rowCount, 3);

    const posterResult = await database.query(
      'SELECT confirm_job_completion($1, $2, $3) AS completed',
      [capacityOccurrenceId, posterId, 'job_poster']
    );
    assert.equal(posterResult.rows[0].completed, false);
    let completed = false;
    for (const { employee_user_id: employeeId } of assignments.rows) {
      const result = await database.query(
        'SELECT confirm_job_completion($1, $2, $3) AS completed',
        [capacityOccurrenceId, employeeId, 'employee']
      );
      completed = result.rows[0].completed;
    }
    assert.equal(completed, true);
    const completionState = await database.query(
      `SELECT jo.status AS occurrence_status,
              count(*) FILTER (WHERE ja.status = 'completed') AS assignments_completed
       FROM job_occurrences AS jo
       JOIN job_assignments AS ja ON ja.occurrence_id = jo.id
       WHERE jo.id = $1
       GROUP BY jo.id`,
      [capacityOccurrenceId]
    );
    assert.equal(completionState.rows[0].occurrence_status, 'completed');
    assert.equal(Number(completionState.rows[0].assignments_completed), 3);

    const withdrawalScenarios = [
      { hours: 30, shouldSucceed: true },
      { hours: 23, shouldSucceed: false },
      { hours: 24, shouldSucceed: true }
    ];
    for (const [index, scenario] of withdrawalScenarios.entries()) {
      const occurrenceId = randomUUID();
      const employeeId = employees[index + 3];
      const withdrawalJobId = await addJob(posterId, {
        title: `Withdrawal fixture ${index}`,
        required: 1
      });
      if (scenario.hours === 24) {
        const client = await database.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            `INSERT INTO job_occurrences (
               id, job_id, scheduled_start, scheduled_end, required_employees
             )
             VALUES ($1, $2, NOW() + INTERVAL '24 hours',
                     NOW() + INTERVAL '25 hours', 1)`,
            [occurrenceId, withdrawalJobId]
          );
          await client.query("UPDATE jobs SET status = 'published' WHERE id = $1", [withdrawalJobId]);
          await client.query(
            'SELECT accept_job_occurrence($1, $2)',
            [occurrenceId, employeeId]
          );
          await client.query(
            'SELECT withdraw_job_assignment($1, $2)',
            [occurrenceId, employeeId]
          );
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      } else {
        await database.query(
          `INSERT INTO job_occurrences (
             id, job_id, scheduled_start, scheduled_end, required_employees
           )
           VALUES ($1, $2, NOW() + ($3 * INTERVAL '1 hour'),
                   NOW() + ($3 * INTERVAL '1 hour') + INTERVAL '1 hour', 1)`,
          [occurrenceId, withdrawalJobId, scenario.hours]
        );
        await database.query("UPDATE jobs SET status = 'published' WHERE id = $1", [withdrawalJobId]);
        await database.query(
          'SELECT accept_job_occurrence($1, $2)',
          [occurrenceId, employeeId]
        );
        if (scenario.shouldSucceed) {
          await database.query(
            'SELECT withdraw_job_assignment($1, $2)',
            [occurrenceId, employeeId]
          );
        } else {
          await assert.rejects(
            database.query('SELECT withdraw_job_assignment($1, $2)', [occurrenceId, employeeId]),
            (error) => error.code === '23514'
          );
          const unchanged = await database.query(
            `SELECT status FROM job_assignments
             WHERE occurrence_id = $1 AND employee_user_id = $2`,
            [occurrenceId, employeeId]
          );
          assert.equal(unchanged.rows[0].status, 'accepted');
        }
      }
    }

    const recurringJobId = await addJob(posterId, {
      title: 'Recurring fixture',
      jobType: 'daily',
      required: 1
    });
    const startsOn = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const endsOn = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const firstStart = new Date(`${startsOn}T12:00:00.000Z`);
    const firstEnd = new Date(`${startsOn}T13:00:00.000Z`);
    await database.query(
      `INSERT INTO job_schedules (
         job_id, frequency, interval_count, starts_on, ends_on,
         start_time, end_time, time_zone
       )
       VALUES ($1, 'daily', 1, $2, $3, '12:00', '13:00', 'UTC')`,
      [recurringJobId, startsOn, endsOn]
    );
    await database.query(
      `INSERT INTO job_occurrences (
         job_id, scheduled_start, scheduled_end, required_employees
       )
       VALUES ($1, $2, $3, 1)`,
      [recurringJobId, firstStart, firstEnd]
    );
    await database.query("UPDATE jobs SET status = 'published' WHERE id = $1", [recurringJobId]);

    const service = createJobsService({
      repository: createJobsRepository(database),
      config: {
        maxEmployees: 100,
        occurrenceHorizonDays: 90,
        generationBatchSize: 100
      }
    });
    const firstRun = await service.generateOccurrences();
    const countAfterFirst = await database.query(
      'SELECT count(*) FROM job_occurrences WHERE job_id = $1',
      [recurringJobId]
    );
    const concurrentRuns = await Promise.all([
      service.generateOccurrences(),
      service.generateOccurrences()
    ]);
    const countAfterConcurrentRuns = await database.query(
      'SELECT count(*) FROM job_occurrences WHERE job_id = $1',
      [recurringJobId]
    );
    const thirdRun = await service.generateOccurrences();
    assert.ok(firstRun.occurrencesCreated >= 2);
    assert.equal(concurrentRuns.reduce((count, run) => count + run.occurrencesCreated, 0), 0);
    assert.equal(thirdRun.occurrencesCreated, 0);
    assert.equal(
      Number(countAfterConcurrentRuns.rows[0].count),
      Number(countAfterFirst.rows[0].count)
    );
  } finally {
    try {
      if (jobIds.length > 0) {
        await database.query(
          'DELETE FROM job_history WHERE job_id = ANY($1::uuid[])',
          [jobIds]
        );
        await database.query(
          'DELETE FROM notifications WHERE reference_id = ANY($1::uuid[])',
          [jobIds]
        );
        await database.query(
          `DELETE FROM job_completion_confirmations
           WHERE occurrence_id IN (SELECT id FROM job_occurrences WHERE job_id = ANY($1::uuid[]))`,
          [jobIds]
        );
        await database.query(
          `DELETE FROM job_assignments
           WHERE occurrence_id IN (SELECT id FROM job_occurrences WHERE job_id = ANY($1::uuid[]))`,
          [jobIds]
        );
        await database.query('DELETE FROM job_occurrences WHERE job_id = ANY($1::uuid[])', [jobIds]);
        await database.query('DELETE FROM job_schedules WHERE job_id = ANY($1::uuid[])', [jobIds]);
        await database.query('DELETE FROM jobs WHERE id = ANY($1::uuid[])', [jobIds]);
      }
      if (userIds.length > 0) {
        await database.query('DELETE FROM employee_profiles WHERE user_id = ANY($1::uuid[])', [userIds]);
        await database.query('DELETE FROM user_roles WHERE user_id = ANY($1::uuid[])', [userIds]);
        await database.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
      }
      if (categorySlug) {
        await database.query('DELETE FROM job_categories WHERE slug = $1', [categorySlug]);
      }
    } finally {
      await database.end();
    }
  }
});
