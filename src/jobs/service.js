import { randomUUID } from 'node:crypto';
import { AuthError, badRequest, conflict, forbidden } from '../auth/errors.js';
import {
  validateAssignmentId,
  validateCreateJob,
  validateDiscoveryQuery,
  validateJobId,
  validateJobOccurrenceId,
  validateJobPatch,
  validatePagination,
  validateWithdrawalReason
} from './validation.js';
import { generateScheduleTimes, localDateString } from './occurrences.js';

function publicJob(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: { id: row.category_slug, name: row.category_name },
    areaName: row.area_name,
    jobType: row.job_type,
    status: row.status.toUpperCase(),
    requiredEmployees: row.required_employees,
    createdAt: row.created_at
  };
}

function durationMinutes(start, end) {
  return Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60_000);
}

function mapDatabaseError(error, operation) {
  const message = typeof error.message === 'string' ? error.message : '';
  if (error.code === '42501') {
    throw forbidden('You are not authorized to perform this operation');
  }
  if (error.code === 'P0002') {
    if (operation === 'withdraw') {
      throw new AuthError(404, 'assignment_not_found', 'No active assignment was found');
    }
    throw new AuthError(404, 'resource_not_found', 'The requested job resource was not found');
  }
  if (error.code === '23505') {
    if (operation === 'accept' && message.includes('already has an assignment')) {
      throw conflict('You already have an assignment for this occurrence', 'already_accepted');
    }
    if (operation === 'confirm') {
      throw conflict('Completion has already been confirmed', 'already_confirmed');
    }
    throw conflict('The requested operation conflicts with existing data');
  }
  if (error.code === '23514') {
    if (message.includes('not eligible')) {
      throw forbidden('Your account is not eligible for this job');
    }
    if (operation === 'withdraw' && message.includes('cutoff')) {
      throw new AuthError(422, 'withdrawal_window_closed', 'The 24-hour withdrawal cutoff has passed');
    }
    if (operation === 'withdraw') {
      throw conflict('This occurrence is no longer available for withdrawal', 'occurrence_unavailable');
    }
    if (operation === 'accept') {
      throw conflict('This occurrence is full or no longer available', 'occurrence_unavailable');
    }
    throw new AuthError(422, 'invalid_job_state', 'The job operation is not valid in its current state');
  }
  if (error.code === '22023') {
    throw badRequest('The request contains an invalid operation value');
  }
  throw error;
}

function writeHistory(client, {
  jobId,
  occurrenceId = null,
  actorId = null,
  eventType,
  details = {}
}) {
  return client.query(
    `INSERT INTO job_history (job_id, occurrence_id, actor_user_id, event_type, details)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [jobId, occurrenceId, actorId, eventType, JSON.stringify(details)]
  );
}

async function generateForSchedule(client, schedule, {
  actorId = null,
  now = new Date(),
  horizonDays,
  limit = 1000
}) {
  const { occurrences, failures } = generateScheduleTimes(schedule, {
    now,
    horizonDays,
    limit
  });
  let created = 0;
  for (const occurrence of occurrences) {
    const result = await client.query(
      `INSERT INTO job_occurrences (
         job_id, scheduled_start, scheduled_end, required_employees
       )
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (job_id, scheduled_start) DO NOTHING
       RETURNING id`,
      [schedule.job_id, occurrence.start, occurrence.end, schedule.required_employees]
    );
    if (result.rows.length === 0) continue;
    created += 1;
    await writeHistory(client, {
      jobId: schedule.job_id,
      occurrenceId: result.rows[0].id,
      actorId,
      eventType: 'occurrence_generated',
      details: { scheduledDate: occurrence.date }
    });
  }

  for (const failure of failures) {
    await client.query(
      `INSERT INTO job_history (job_id, actor_user_id, event_type, details)
       SELECT $1, $2, 'occurrence_generation_failed', $3::jsonb
       WHERE NOT EXISTS (
         SELECT 1 FROM job_history
         WHERE job_id = $1
           AND event_type = 'occurrence_generation_failed'
           AND details->>'scheduledDate' = $4
       )`,
      [
        schedule.job_id,
        actorId,
        JSON.stringify({ scheduledDate: failure.date, reason: failure.reason }),
        failure.date
      ]
    );
  }
  return { created, failures: failures.length };
}

function notificationBody(message) {
  return message;
}

export function createJobsService({ repository, config }) {
  return {
    async getCategories() {
      const { rows } = await repository.query(
        `SELECT slug, name
         FROM job_categories
         WHERE is_active
         ORDER BY name, slug`
      );
      return rows.map(({ slug, name }) => ({ id: slug, name }));
    },

    async getCategory(categoryId) {
      if (typeof categoryId !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(categoryId)) {
        throw badRequest('categoryId must be a valid category slug');
      }
      const { rows } = await repository.query(
        `SELECT slug, name
         FROM job_categories
         WHERE slug = $1 AND is_active`,
        [categoryId]
      );
      if (!rows[0]) throw new AuthError(404, 'category_not_found', 'Category not found');
      return { id: rows[0].slug, name: rows[0].name };
    },

    async createJob(posterId, body) {
      const input = validateCreateJob(body, { maxEmployees: config.maxEmployees });
      try {
        return await repository.transaction(async (client) => {
          const category = await client.query(
            'SELECT name FROM job_categories WHERE slug = $1 AND is_active FOR SHARE',
            [input.categorySlug]
          );
          if (!category.rows[0]) {
            throw new AuthError(422, 'inactive_category', 'Select an active job category');
          }
          const posterRole = await client.query(
            `SELECT 1
             FROM user_roles AS ur
             JOIN roles AS r ON r.id = ur.role_id
             JOIN users AS u ON u.id = ur.user_id
             WHERE ur.user_id = $1 AND r.name = 'job_poster' AND u.active`,
            [posterId]
          );
          if (posterRole.rows.length === 0) {
            throw forbidden('An active Job Poster role is required');
          }

          const created = await client.query(
            `INSERT INTO jobs (
               poster_user_id, category_slug, title, description, address,
               area_name, location, required_employees, job_type, status
             )
             VALUES (
               $1, $2, $3, $4, $5, $6,
               ST_SetSRID(ST_MakePoint($7, $8), 4326)::geography,
               $9, $10, 'published'
             )
             RETURNING id, status`,
            [
              posterId,
              input.categorySlug,
              input.title,
              input.description,
              input.address,
              input.areaName,
              input.location.longitude,
              input.location.latitude,
              input.requiredEmployees,
              input.jobType
            ]
          );
          const job = created.rows[0];
          if (input.jobType === 'one_time') {
            await client.query(
              `INSERT INTO job_occurrences (
                 job_id, scheduled_start, scheduled_end, required_employees
               )
               VALUES ($1, $2, $3, $4)`,
              [job.id, input.oneTime.startAt, input.oneTime.endAt, input.requiredEmployees]
            );
            await writeHistory(client, {
              jobId: job.id,
              actorId: posterId,
              eventType: 'occurrence_generated',
              details: { scheduledDate: input.oneTime.startAt.toISOString().slice(0, 10) }
            });
          } else {
            const recurrence = input.recurrence;
            const scheduleResult = await client.query(
              `INSERT INTO job_schedules (
                 job_id, frequency, interval_count, days_of_week,
                 starts_on, ends_on, start_time, end_time, time_zone
               )
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
               RETURNING id, job_id, frequency, interval_count, days_of_week,
                         starts_on, ends_on, start_time::text, end_time::text,
                         time_zone, active`,
              [
                job.id,
                recurrence.frequency,
                recurrence.intervalCount,
                recurrence.daysOfWeek,
                recurrence.startsOn,
                recurrence.endsOn,
                recurrence.startTime,
                recurrence.endTime,
                recurrence.timeZone
              ]
            );
            const generation = await generateForSchedule(client, {
              ...scheduleResult.rows[0],
              required_employees: input.requiredEmployees
            }, {
              actorId: posterId,
              now: new Date(),
              horizonDays: config.occurrenceHorizonDays
            });
            if (generation.created === 0) {
              throw new AuthError(
                422,
                'no_future_occurrences',
                'The recurrence must produce at least one future occurrence within the generation horizon'
              );
            }
          }

          await writeHistory(client, {
            jobId: job.id,
            actorId: posterId,
            eventType: 'job_created',
            details: {
              categorySlug: input.categorySlug,
              jobType: input.jobType,
              requiredEmployees: input.requiredEmployees
            }
          });
          await writeHistory(client, {
            jobId: job.id,
            actorId: posterId,
            eventType: 'job_published'
          });
          await client.query(
            `INSERT INTO notifications (
               recipient_user_id, notification_type, title, body, reference_type,
               reference_id, dedupe_key
             )
             SELECT ep.user_id, 'matching_job_published', 'New matching job',
                    $2, 'job', $1, 'job-published:' || $1::text
             FROM employee_categories AS ec
             JOIN employee_profiles AS ep ON ep.user_id = ec.employee_user_id
             JOIN users AS u ON u.id = ep.user_id
             JOIN jobs AS j ON j.id = $1
             WHERE ec.category_slug = $3
               AND ep.availability_status = 'available'
               AND ST_DWithin(ep.location, j.location, 5000)
               AND u.active
             ON CONFLICT (recipient_user_id, dedupe_key)
               WHERE dedupe_key IS NOT NULL DO NOTHING`,
            [
              job.id,
              notificationBody(`A new ${category.rows[0].name} job is available in your selected category.`),
              input.categorySlug
            ]
          );
          return { jobId: job.id, status: job.status.toUpperCase() };
        });
      } catch (error) {
        mapDatabaseError(error, 'create');
      }
    },

    async listMyPosted(posterId, query) {
      const { page, limit, offset } = validatePagination(query);
      const { rows } = await repository.query(
        `SELECT j.id, j.title, j.category_slug, jc.name AS category_name,
                j.job_type, j.status, j.required_employees, j.created_at,
                count(*) OVER() AS total_count
         FROM jobs AS j
         JOIN job_categories AS jc ON jc.slug = j.category_slug
         WHERE j.poster_user_id = $1
         ORDER BY j.created_at DESC, j.id
         LIMIT $2 OFFSET $3`,
        [posterId, limit, offset]
      );
      const count = rows.length > 0
        ? rows[0].total_count
        : (await repository.query(
          'SELECT count(*) FROM jobs WHERE poster_user_id = $1',
          [posterId]
        )).rows[0].count;
      return {
        jobs: rows.map((row) => ({
          id: row.id,
          title: row.title,
          category: { id: row.category_slug, name: row.category_name },
          jobType: row.job_type,
          status: row.status.toUpperCase(),
          requiredEmployees: row.required_employees,
          createdAt: row.created_at
        })),
        page,
        limit,
        total: Number(count)
      };
    },

    async getMyJobHistory(posterId, jobId, query) {
      const id = validateJobId(jobId);
      const { page, limit, offset } = validatePagination(query);
      const owned = await repository.query(
        'SELECT 1 FROM jobs WHERE id = $1 AND poster_user_id = $2',
        [id, posterId]
      );
      if (!owned.rows[0]) throw new AuthError(404, 'job_not_found', 'Job not found');
      const { rows } = await repository.query(
        `SELECT h.id, h.occurrence_id, h.actor_user_id, h.event_type,
                h.details, h.created_at, count(*) OVER() AS total_count
         FROM job_history AS h
         JOIN jobs AS j ON j.id = h.job_id
         WHERE h.job_id = $1 AND j.poster_user_id = $2
         ORDER BY h.created_at DESC, h.id DESC
         LIMIT $3 OFFSET $4`,
        [id, posterId, limit, offset]
      );
      const count = rows.length > 0
        ? rows[0].total_count
        : (await repository.query(
          'SELECT count(*) FROM job_history WHERE job_id = $1',
          [id]
        )).rows[0].count;
      return {
        events: rows.map((row) => ({
          id: row.id,
          occurrenceId: row.occurrence_id,
          actorUserId: row.actor_user_id,
          eventType: row.event_type,
          details: row.details,
          createdAt: row.created_at
        })),
        page,
        limit,
        total: Number(count)
      };
    },

    async getMyPostedJob(posterId, jobId) {
      const id = validateJobId(jobId);
      const { rows } = await repository.query(
        `SELECT j.id, j.poster_user_id, j.category_slug, jc.name AS category_name,
                j.title, j.description, j.address, j.area_name,
                ST_Y(j.location::geometry) AS latitude,
                ST_X(j.location::geometry) AS longitude,
                j.required_employees, j.job_type, j.status, j.created_at, j.updated_at
         FROM jobs AS j
         JOIN job_categories AS jc ON jc.slug = j.category_slug
         WHERE j.id = $1 AND j.poster_user_id = $2`,
        [id, posterId]
      );
      if (!rows[0]) throw new AuthError(404, 'job_not_found', 'Job not found');
      const row = rows[0];
      return {
        ...publicJob(row),
        address: row.address,
        location: { latitude: Number(row.latitude), longitude: Number(row.longitude) },
        updatedAt: row.updated_at
      };
    },

    async updateMyJob(posterId, jobId, body) {
      const id = validateJobId(jobId);
      const update = validateJobPatch(body);
      const updateEventId = randomUUID();
      return repository.transaction(async (client) => {
        const found = await client.query(
          `SELECT id, status
           FROM jobs
           WHERE id = $1 AND poster_user_id = $2
           FOR UPDATE`,
          [id, posterId]
        );
        const current = found.rows[0];
        if (!current) throw new AuthError(404, 'job_not_found', 'Job not found');
        if (['cancelled', 'completed'].includes(current.status)) {
          throw conflict('A cancelled or completed job cannot be changed', 'terminal_job');
        }
        if (update.status && update.status !== current.status) {
          const allowed = (current.status === 'published' && update.status === 'paused')
            || (current.status === 'paused' && update.status === 'published')
            || (current.status === 'draft' && update.status === 'published');
          if (!allowed) throw conflict('Invalid job status transition', 'invalid_status_transition');
        }
        if (update.address !== undefined) {
          const assignments = await client.query(
            `SELECT EXISTS (
               SELECT 1
               FROM job_occurrences AS jo
               JOIN job_assignments AS ja ON ja.occurrence_id = jo.id
               WHERE jo.job_id = $1 AND ja.status IN ('accepted', 'completed')
             ) AS has_assignments`,
            [id]
          );
          if (assignments.rows[0].has_assignments) {
            throw conflict('The address cannot change after an employee accepts an occurrence');
          }
        }
        const entries = Object.entries(update);
        const assignments = [];
        const values = [id];
        for (const [field, value] of entries) {
          values.push(value);
          assignments.push(`${{
            title: 'title',
            description: 'description',
            address: 'address',
            areaName: 'area_name',
            status: 'status'
          }[field]} = $${values.length}`);
        }
        const result = await client.query(
          `UPDATE jobs
           SET ${assignments.join(', ')}, updated_at = NOW()
           WHERE id = $1
           RETURNING id, status`,
          values
        );
        const updatedJob = result.rows[0];
        await writeHistory(client, {
          jobId: id,
          actorId: posterId,
          eventType: update.status === 'published' && current.status !== 'published'
            ? 'job_published'
            : 'job_updated',
          details: { fields: entries.map(([field]) => field) }
        });
        await client.query(
          `INSERT INTO notifications (
             recipient_user_id, notification_type, title, body, reference_type,
             reference_id, dedupe_key
           )
           SELECT DISTINCT ja.employee_user_id, 'job_updated', 'Job updated',
                  'A job you accepted has been updated. Review the latest details.',
                  'job', $1, 'job-updated:' || $2::text
           FROM job_occurrences AS jo
           JOIN job_assignments AS ja ON ja.occurrence_id = jo.id
           WHERE jo.job_id = $1 AND ja.status = 'accepted'
           ON CONFLICT (recipient_user_id, dedupe_key)
             WHERE dedupe_key IS NOT NULL DO NOTHING`,
          [id, updateEventId]
        );
        return { jobId: updatedJob.id, status: updatedJob.status.toUpperCase() };
      });
    },

    async cancelMyJob(posterId, jobId) {
      const id = validateJobId(jobId);
      return repository.transaction(async (client) => {
        const found = await client.query(
          `SELECT id, status
           FROM jobs
           WHERE id = $1 AND poster_user_id = $2
           FOR UPDATE`,
          [id, posterId]
        );
        const job = found.rows[0];
        if (!job) throw new AuthError(404, 'job_not_found', 'Job not found');
        if (!['draft', 'published', 'paused'].includes(job.status)) {
          throw conflict('This job can no longer be cancelled', 'job_not_cancellable');
        }
        const started = await client.query(
          `SELECT EXISTS (
             SELECT 1 FROM job_occurrences
             WHERE job_id = $1
               AND scheduled_start <= NOW()
               AND status NOT IN ('cancelled', 'completed')
           ) AS has_started`,
          [id]
        );
        if (started.rows[0].has_started) {
          throw conflict('A job with a started occurrence cannot be cancelled', 'job_already_started');
        }
        const notifications = await client.query(
          `INSERT INTO notifications (
             recipient_user_id, notification_type, title, body, reference_type,
             reference_id, dedupe_key
           )
           SELECT DISTINCT ja.employee_user_id, 'job_cancelled', 'Job cancelled',
                  'A job you accepted has been cancelled.', 'job', $1,
                  'job-cancelled:' || $1::text
           FROM job_occurrences AS jo
           JOIN job_assignments AS ja ON ja.occurrence_id = jo.id
           WHERE jo.job_id = $1 AND ja.status = 'accepted'
           ON CONFLICT (recipient_user_id, dedupe_key)
             WHERE dedupe_key IS NOT NULL DO NOTHING
           RETURNING id`,
          [id]
        );
        await client.query(
          `UPDATE job_assignments
           SET status = 'cancelled', updated_at = NOW()
           WHERE status = 'accepted'
             AND occurrence_id IN (
               SELECT id FROM job_occurrences WHERE job_id = $1
             )`,
          [id]
        );
        await client.query(
          `UPDATE job_occurrences
           SET status = 'cancelled', updated_at = NOW()
           WHERE job_id = $1 AND status IN ('open', 'filled')`,
          [id]
        );
        await client.query(
          "UPDATE jobs SET status = 'cancelled', updated_at = NOW() WHERE id = $1",
          [id]
        );
        await writeHistory(client, {
          jobId: id,
          actorId: posterId,
          eventType: 'job_cancelled',
          details: { notificationsCreated: notifications.rowCount }
        });
        return { jobId: id, status: 'CANCELLED' };
      });
    },

    async setEmployeeAvailability(userId, value) {
      const status = value?.availabilityStatus;
      if (!['available', 'unavailable'].includes(status)) {
        throw badRequest('availabilityStatus must be available or unavailable');
      }
      const { rows } = await repository.query(
        `UPDATE employee_profiles
         SET availability_status = $2, updated_at = NOW()
         WHERE user_id = $1
         RETURNING availability_status`,
        [userId, status]
      );
      if (!rows[0]) throw new AuthError(404, 'employee_profile_not_found', 'Employee profile not found');
      return { availabilityStatus: rows[0].availability_status };
    },

    async getAvailableJobs(employeeId, query) {
      const filters = validateDiscoveryQuery(query);
      try {
        const { rows } = await repository.query(
          `SELECT n.occurrence_id, n.job_id, n.title, n.description,
                  n.category_slug, jc.name AS category_name, n.area_name,
                  n.scheduled_start, n.scheduled_end, n.required_employees,
                  n.accepted_employees, n.available_positions, n.distance_km,
                  j.job_type,
                  s.time_zone
           FROM find_nearby_job_occurrences($1, $2) AS n
           JOIN jobs AS j ON j.id = n.job_id
           JOIN job_categories AS jc ON jc.slug = n.category_slug
           LEFT JOIN job_schedules AS s ON s.job_id = j.id
           WHERE ($3::text IS NULL OR n.category_slug = $3)
             AND (
               $4::date IS NULL
               OR (
                 n.scheduled_start >= ($4::date::timestamp AT TIME ZONE 'UTC')
                 AND n.scheduled_start < (($4::date + 1)::timestamp AT TIME ZONE 'UTC')
               )
             )
             AND NOT EXISTS (
               SELECT 1 FROM job_assignments AS ja
               WHERE ja.occurrence_id = n.occurrence_id
                 AND ja.employee_user_id = $1
             )
           ORDER BY n.scheduled_start, n.distance_km, n.job_id
           LIMIT $5 OFFSET $6`,
          [
            employeeId,
            filters.radiusKm,
            filters.categoryId,
            filters.date,
            filters.limit + 1,
            filters.offset
          ]
        );
        const hasMore = rows.length > filters.limit;
        const jobs = rows.slice(0, filters.limit).map((row) => ({
          id: row.job_id,
          occurrenceId: row.occurrence_id,
          title: row.title,
          description: row.description,
          category: { id: row.category_slug, name: row.category_name },
          areaName: row.area_name,
          distanceKm: Number(row.distance_km),
          scheduledStart: row.scheduled_start,
          scheduledEnd: row.scheduled_end,
          durationMinutes: durationMinutes(row.scheduled_start, row.scheduled_end),
          requiredEmployees: row.required_employees,
          acceptedEmployees: Number(row.accepted_employees),
          availablePositions: Number(row.available_positions),
          jobType: row.job_type,
          timeZone: row.time_zone || 'UTC'
        }));
        return {
          jobs,
          page: filters.page,
          limit: filters.limit,
          hasMore
        };
      } catch (error) {
        if (error.code === '23514' && error.message?.includes('location is required')) {
          throw new AuthError(422, 'employee_location_required', 'Set an employee location before searching');
        }
        mapDatabaseError(error, 'discovery');
      }
    },

    async getJobDetails(userId, roles, jobId) {
      const id = validateJobId(jobId);
      const found = await repository.query(
        `SELECT j.id, j.poster_user_id, j.category_slug, jc.name AS category_name,
                j.title, j.description, j.area_name, j.required_employees,
                j.job_type, j.status, j.created_at
         FROM jobs AS j
         JOIN job_categories AS jc ON jc.slug = j.category_slug
         WHERE j.id = $1`,
        [id]
      );
      const job = found.rows[0];
      if (!job) throw new AuthError(404, 'job_not_found', 'Job not found');
      const isPoster = job.poster_user_id === userId;
      let hasAcceptedAssignment = false;
      if (!isPoster && roles.includes('employee')) {
        const assignment = await repository.query(
          `SELECT EXISTS (
             SELECT 1
             FROM job_occurrences AS jo
             JOIN job_assignments AS ja ON ja.occurrence_id = jo.id
             WHERE jo.job_id = $1
               AND ja.employee_user_id = $2
               AND ja.status IN ('accepted', 'completed')
           ) AS assigned`,
          [id, userId]
        );
        hasAcceptedAssignment = assignment.rows[0].assigned;
      }
      if (!isPoster && job.status !== 'published' && !hasAcceptedAssignment) {
        throw new AuthError(404, 'job_not_found', 'Job not found');
      }
      const response = publicJob(job);
      response.occurrences = await this.getJobOccurrences(userId, roles, id, true);

      if (isPoster) {
        const privateDetails = await repository.query(
          `SELECT j.address,
                  COALESCE((
                    SELECT jsonb_agg(jsonb_build_object(
                      'fullName', u.full_name,
                      'email', u.email,
                      'mobileNumber', u.mobile_number
                    ) ORDER BY u.full_name)
                    FROM job_occurrences AS jo
                    JOIN job_assignments AS ja ON ja.occurrence_id = jo.id
                    JOIN users AS u ON u.id = ja.employee_user_id
                    WHERE jo.job_id = j.id
                      AND ja.status IN ('accepted', 'completed')
                      AND u.active
                  ), '[]'::jsonb) AS employees
           FROM jobs AS j
           WHERE j.id = $1 AND j.poster_user_id = $2`,
          [id, userId]
        );
        response.address = privateDetails.rows[0].address;
        response.acceptedEmployees = privateDetails.rows[0].employees;
      } else if (hasAcceptedAssignment) {
        const privateDetails = await repository.query(
          `SELECT j.address, u.full_name, u.email, u.mobile_number
           FROM jobs AS j
           JOIN job_occurrences AS jo ON jo.job_id = j.id
           JOIN job_assignments AS ja ON ja.occurrence_id = jo.id
           JOIN users AS u ON u.id = j.poster_user_id
           WHERE j.id = $1
             AND ja.employee_user_id = $2
             AND ja.status IN ('accepted', 'completed')
             AND u.active
           ORDER BY jo.scheduled_start
           LIMIT 1`,
          [id, userId]
        );
        if (privateDetails.rows[0]) {
          response.address = privateDetails.rows[0].address;
          response.posterContact = {
            fullName: privateDetails.rows[0].full_name,
            email: privateDetails.rows[0].email,
            mobileNumber: privateDetails.rows[0].mobile_number
          };
        }
      }
      return response;
    },

    async getJobOccurrences(userId, roles, jobId, internal = false) {
      const id = validateJobId(jobId);
      const parent = await repository.query(
        `SELECT id, poster_user_id, status
         FROM jobs WHERE id = $1`,
        [id]
      );
      const job = parent.rows[0];
      if (!job) {
        throw new AuthError(404, 'job_not_found', 'Job not found');
      }
      const isPoster = job.poster_user_id === userId;
      let hasAcceptedAssignment = false;
      if (!isPoster && roles.includes('employee')) {
        const assignment = await repository.query(
          `SELECT EXISTS (
             SELECT 1
             FROM job_occurrences AS jo
             JOIN job_assignments AS ja ON ja.occurrence_id = jo.id
             WHERE jo.job_id = $1
               AND ja.employee_user_id = $2
               AND ja.status IN ('accepted', 'completed')
           ) AS assigned`,
          [id, userId]
        );
        hasAcceptedAssignment = assignment.rows[0].assigned;
      }
      if (!isPoster && job.status !== 'published' && !hasAcceptedAssignment) {
        throw new AuthError(404, 'job_not_found', 'Job not found');
      }
      const { page, limit, offset } = internal
        ? { page: 1, limit: 100, offset: 0 }
        : validatePagination({});
      const { rows } = await repository.query(
        `SELECT jo.id, jo.scheduled_start, jo.scheduled_end,
                jo.required_employees, jo.status,
                count(ja.id) FILTER (WHERE ja.status = 'accepted') AS accepted_count,
                count(*) OVER() AS total_count
         FROM job_occurrences AS jo
         LEFT JOIN job_assignments AS ja ON ja.occurrence_id = jo.id
         WHERE jo.job_id = $1
         GROUP BY jo.id
         ORDER BY jo.scheduled_start, jo.id
         LIMIT $2 OFFSET $3`,
        [id, limit, offset]
      );
      return internal
        ? rows.map((row) => ({
          id: row.id,
          scheduledStart: row.scheduled_start,
          scheduledEnd: row.scheduled_end,
          status: row.status.toUpperCase(),
          requiredEmployees: row.required_employees,
          acceptedEmployees: Number(row.accepted_count),
          availablePositions: Math.max(0, row.required_employees - Number(row.accepted_count))
        }))
        : {
          occurrences: rows.map((row) => ({
            id: row.id,
            scheduledStart: row.scheduled_start,
            scheduledEnd: row.scheduled_end,
            status: row.status.toUpperCase(),
            requiredEmployees: row.required_employees,
            availablePositions: Math.max(0, row.required_employees - Number(row.accepted_count))
          })),
          page,
          limit,
          total: Number(rows[0]?.total_count || 0)
        };
    },

    async getOccurrenceDetails(userId, roles, jobId, occurrenceId) {
      const job = validateJobId(jobId);
      const occurrence = validateJobOccurrenceId(occurrenceId);
      const found = await repository.query(
        `SELECT jo.id, jo.job_id, jo.scheduled_start, jo.scheduled_end,
                jo.required_employees, jo.status,
                j.poster_user_id, j.status AS job_status,
                j.category_slug, jc.name AS category_name, j.title,
                j.description, j.area_name, j.job_type,
                count(ja.id) FILTER (WHERE ja.status = 'accepted') AS accepted_count
         FROM job_occurrences AS jo
         JOIN jobs AS j ON j.id = jo.job_id
         JOIN job_categories AS jc ON jc.slug = j.category_slug
         LEFT JOIN job_assignments AS ja ON ja.occurrence_id = jo.id
         WHERE jo.id = $1 AND j.id = $2
         GROUP BY jo.id, j.id, jc.name`,
        [occurrence, job]
      );
      const row = found.rows[0];
      if (!row) throw new AuthError(404, 'occurrence_not_found', 'Occurrence not found');
      const isPoster = row.poster_user_id === userId;
      let isAssigned = false;
      if (!isPoster && roles.includes('employee')) {
        const assignment = await repository.query(
          `SELECT EXISTS (
             SELECT 1 FROM job_assignments
             WHERE occurrence_id = $1
               AND employee_user_id = $2
               AND status IN ('accepted', 'completed')
           ) AS assigned`,
          [occurrence, userId]
        );
        isAssigned = assignment.rows[0].assigned;
      }
      if (!isPoster && row.job_status !== 'published' && !isAssigned) {
        throw new AuthError(404, 'occurrence_not_found', 'Occurrence not found');
      }
      const response = {
        id: row.id,
        job: {
          id: job,
          title: row.title,
          description: row.description,
          category: { id: row.category_slug, name: row.category_name },
          areaName: row.area_name,
          jobType: row.job_type
        },
        scheduledStart: row.scheduled_start,
        scheduledEnd: row.scheduled_end,
        status: row.status.toUpperCase(),
        requiredEmployees: row.required_employees,
        acceptedEmployees: Number(row.accepted_count),
        availablePositions: Math.max(0, row.required_employees - Number(row.accepted_count))
      };
      if (isPoster) {
        const privateData = await repository.query(
          `SELECT j.address FROM jobs AS j
           WHERE j.id = $1 AND j.poster_user_id = $2`,
          [job, userId]
        );
        response.address = privateData.rows[0].address;
      } else if (isAssigned) {
        const privateData = await repository.query(
          `SELECT j.address, u.full_name, u.email, u.mobile_number
           FROM jobs AS j
           JOIN job_assignments AS ja ON ja.occurrence_id = $2
           JOIN users AS u ON u.id = j.poster_user_id
           WHERE j.id = $1
             AND ja.employee_user_id = $3
             AND ja.status IN ('accepted', 'completed')
             AND u.active`,
          [job, occurrence, userId]
        );
        if (privateData.rows[0]) {
          response.address = privateData.rows[0].address;
          response.posterContact = {
            fullName: privateData.rows[0].full_name,
            email: privateData.rows[0].email,
            mobileNumber: privateData.rows[0].mobile_number
          };
        }
      }
      return response;
    },

    async acceptOccurrence(employeeId, jobId, occurrenceId) {
      const job = validateJobId(jobId);
      const occurrence = validateJobOccurrenceId(occurrenceId);
      try {
        return await repository.transaction(async (client) => {
          const target = await client.query(
            `SELECT j.poster_user_id, j.status AS job_status, j.title,
                    jo.status AS occurrence_status, jo.required_employees
             FROM jobs AS j
             JOIN job_occurrences AS jo ON jo.job_id = j.id
             WHERE j.id = $1 AND jo.id = $2`,
            [job, occurrence]
          );
          if (!target.rows[0]) throw new AuthError(404, 'occurrence_not_found', 'Occurrence not found');
          const accepted = await client.query(
            'SELECT accept_job_occurrence($1, $2) AS assignment_id',
            [occurrence, employeeId]
          );
          const assignmentId = accepted.rows[0].assignment_id;
          const occurrenceState = await client.query(
            `SELECT status,
                    (SELECT count(*) FROM job_assignments
                     WHERE occurrence_id = $1 AND status = 'accepted') AS accepted_count
             FROM job_occurrences WHERE id = $1`,
            [occurrence]
          );
          await client.query(
            `INSERT INTO notifications (
               recipient_user_id, notification_type, title, body, reference_type,
               reference_id, occurrence_id, dedupe_key
             )
             VALUES ($1, 'employee_accepted', 'Employee accepted a job',
                     'An employee accepted one of your job occurrences.',
                     'job', $2, $3, 'employee-accepted:' || $4::text)
             ON CONFLICT (recipient_user_id, dedupe_key)
               WHERE dedupe_key IS NOT NULL DO NOTHING`,
            [target.rows[0].poster_user_id, job, occurrence, assignmentId]
          );
          if (occurrenceState.rows[0].status === 'filled') {
            await client.query(
              `INSERT INTO notifications (
                 recipient_user_id, notification_type, title, body, reference_type,
                 reference_id, occurrence_id, dedupe_key
               )
               VALUES ($1, 'job_became_full', 'Occurrence is full',
                       'All positions for an occurrence have been accepted.',
                       'job', $2, $3, 'occurrence-full:' || $3::text)
               ON CONFLICT (recipient_user_id, dedupe_key)
                 WHERE dedupe_key IS NOT NULL DO NOTHING`,
              [target.rows[0].poster_user_id, job, occurrence]
            );
          }
          return {
            assignmentId,
            jobId: job,
            occurrenceId: occurrence,
            status: 'ACCEPTED',
            acceptedEmployees: Number(occurrenceState.rows[0].accepted_count),
            availablePositions: Math.max(
              0,
              target.rows[0].required_employees - Number(occurrenceState.rows[0].accepted_count)
            )
          };
        });
      } catch (error) {
        mapDatabaseError(error, 'accept');
      }
    },

    async listMyAccepted(employeeId, query) {
      const { page, limit, offset } = validatePagination(query);
      const { rows } = await repository.query(
        `SELECT ja.id AS assignment_id, ja.status AS assignment_status,
                ja.accepted_at, ja.withdrawn_at, ja.withdrawal_reason,
                jo.id AS occurrence_id, jo.scheduled_start, jo.scheduled_end,
                jo.status AS occurrence_status, jo.required_employees,
                j.id AS job_id, j.title, j.description, j.address,
                j.area_name, j.job_type, j.status AS job_status,
                j.category_slug, jc.name AS category_name,
                (NOW() <= jo.scheduled_start - INTERVAL '24 hours'
                  AND ja.status = 'accepted'
                  AND jo.status NOT IN ('cancelled', 'completed')
                  AND j.status NOT IN ('cancelled', 'completed')) AS withdrawal_eligible,
                (SELECT count(*) FROM job_completion_confirmations AS cc
                 WHERE cc.occurrence_id = jo.id
                   AND cc.confirmer_role = 'employee') AS employee_confirmations,
                EXISTS (
                  SELECT 1 FROM job_completion_confirmations AS cc
                  WHERE cc.occurrence_id = jo.id AND cc.confirmer_role = 'job_poster'
                ) AS poster_confirmed,
                count(*) OVER() AS total_count
         FROM job_assignments AS ja
         JOIN job_occurrences AS jo ON jo.id = ja.occurrence_id
         JOIN jobs AS j ON j.id = jo.job_id
         JOIN job_categories AS jc ON jc.slug = j.category_slug
         WHERE ja.employee_user_id = $1
           AND ja.status IN ('accepted', 'completed')
         ORDER BY jo.scheduled_start DESC, ja.id
         LIMIT $2 OFFSET $3`,
        [employeeId, limit, offset]
      );
      const count = rows.length > 0
        ? rows[0].total_count
        : (await repository.query(
          `SELECT count(*)
           FROM job_assignments
           WHERE employee_user_id = $1 AND status IN ('accepted', 'completed')`,
          [employeeId]
        )).rows[0].count;
      return {
        assignments: rows.map((row) => ({
          assignmentId: row.assignment_id,
          status: row.assignment_status.toUpperCase(),
          acceptedAt: row.accepted_at,
          occurrence: {
            id: row.occurrence_id,
            scheduledStart: row.scheduled_start,
            scheduledEnd: row.scheduled_end,
            status: row.occurrence_status.toUpperCase(),
            requiredEmployees: row.required_employees,
            completion: {
              posterConfirmed: row.poster_confirmed,
              employeeConfirmations: Number(row.employee_confirmations),
              completed: row.occurrence_status === 'completed'
            }
          },
          job: {
            id: row.job_id,
            title: row.title,
            description: row.description,
            category: { id: row.category_slug, name: row.category_name },
            address: row.address,
            areaName: row.area_name,
            jobType: row.job_type,
            status: row.job_status.toUpperCase()
          },
          withdrawal: {
            eligible: row.withdrawal_eligible,
            withdrawnAt: row.withdrawn_at,
            reason: row.withdrawal_reason
          }
        })),
        page,
        limit,
        total: Number(count)
      };
    },

    async getMyAccepted(employeeId, assignmentId) {
      const id = validateAssignmentId(assignmentId);
      const { rows } = await repository.query(
        `SELECT ja.id AS assignment_id, ja.status AS assignment_status,
                ja.accepted_at, ja.withdrawn_at, ja.withdrawal_reason,
                jo.id AS occurrence_id, jo.scheduled_start, jo.scheduled_end,
                jo.status AS occurrence_status, jo.required_employees,
                j.id AS job_id, j.title, j.description, j.address,
                j.area_name, j.job_type, j.status AS job_status,
                j.category_slug, jc.name AS category_name,
                (NOW() <= jo.scheduled_start - INTERVAL '24 hours'
                  AND ja.status = 'accepted'
                  AND jo.status NOT IN ('cancelled', 'completed')
                  AND j.status NOT IN ('cancelled', 'completed')) AS withdrawal_eligible
         FROM job_assignments AS ja
         JOIN job_occurrences AS jo ON jo.id = ja.occurrence_id
         JOIN jobs AS j ON j.id = jo.job_id
         JOIN job_categories AS jc ON jc.slug = j.category_slug
         WHERE ja.id = $1 AND ja.employee_user_id = $2
           AND ja.status IN ('accepted', 'completed')`,
        [id, employeeId]
      );
      const row = rows[0];
      if (!row) throw new AuthError(404, 'assignment_not_found', 'Assignment not found');
      return {
        assignmentId: row.assignment_id,
        status: row.assignment_status.toUpperCase(),
        acceptedAt: row.accepted_at,
        occurrence: {
          id: row.occurrence_id,
          scheduledStart: row.scheduled_start,
          scheduledEnd: row.scheduled_end,
          status: row.occurrence_status.toUpperCase(),
          requiredEmployees: row.required_employees
        },
        job: {
          id: row.job_id,
          title: row.title,
          description: row.description,
          category: { id: row.category_slug, name: row.category_name },
          address: row.address,
          areaName: row.area_name,
          jobType: row.job_type,
          status: row.job_status.toUpperCase()
        },
        withdrawal: {
          eligible: row.withdrawal_eligible,
          withdrawnAt: row.withdrawn_at,
          reason: row.withdrawal_reason
        }
      };
    },

    async withdrawOccurrence(employeeId, jobId, occurrenceId, body) {
      const job = validateJobId(jobId);
      const occurrence = validateJobOccurrenceId(occurrenceId);
      const reason = validateWithdrawalReason(body?.reason);
      try {
        return await repository.transaction(async (client) => {
          const result = await client.query(
            `SELECT j.id
             FROM jobs AS j
             JOIN job_occurrences AS jo ON jo.job_id = j.id
             WHERE j.id = $1 AND jo.id = $2`,
            [job, occurrence]
          );
          if (!result.rows[0]) throw new AuthError(404, 'occurrence_not_found', 'Occurrence not found');
          await client.query('SELECT withdraw_job_assignment($1, $2)', [occurrence, employeeId]);
          const withdrawn = await client.query(
            `UPDATE job_assignments
             SET withdrawal_reason = $3
             WHERE occurrence_id = $1 AND employee_user_id = $2 AND status = 'withdrawn'
             RETURNING id`,
            [occurrence, employeeId, reason]
          );
          const poster = await client.query(
            'SELECT poster_user_id FROM jobs WHERE id = $1',
            [job]
          );
          await client.query(
            `INSERT INTO notifications (
               recipient_user_id, notification_type, title, body, reference_type,
               reference_id, occurrence_id, dedupe_key
             )
             VALUES ($1, 'employee_withdrew', 'Employee withdrew',
                     'An employee withdrew from one of your occurrences.',
                     'job', $2, $3, 'employee-withdrew:' || $4::text)
             ON CONFLICT (recipient_user_id, dedupe_key)
               WHERE dedupe_key IS NOT NULL DO NOTHING`,
            [poster.rows[0].poster_user_id, job, occurrence, withdrawn.rows[0].id]
          );
          return { jobId: job, occurrenceId: occurrence, status: 'WITHDRAWN' };
        });
      } catch (error) {
        mapDatabaseError(error, 'withdraw');
      }
    },

    async confirmCompletion(userId, roles, jobId, occurrenceId) {
      const job = validateJobId(jobId);
      const occurrence = validateJobOccurrenceId(occurrenceId);
      try {
        return await repository.transaction(async (client) => {
          const found = await client.query(
            `SELECT j.poster_user_id, j.status AS job_status,
                    jo.status AS occurrence_status
             FROM jobs AS j
             JOIN job_occurrences AS jo ON jo.job_id = j.id
             WHERE j.id = $1 AND jo.id = $2
             FOR UPDATE OF jo`,
            [job, occurrence]
          );
          const target = found.rows[0];
          if (!target) throw new AuthError(404, 'occurrence_not_found', 'Occurrence not found');
          let confirmerRole;
          if (target.poster_user_id === userId && roles.includes('job_poster')) {
            confirmerRole = 'job_poster';
          } else if (roles.includes('employee')) {
            confirmerRole = 'employee';
          } else {
            throw forbidden('Only the job poster or an assigned employee can confirm completion');
          }
          const beforeJobStatus = target.job_status;
          const result = await client.query(
            'SELECT confirm_job_completion($1, $2, $3) AS completed',
            [occurrence, userId, confirmerRole]
          );
          const completed = result.rows[0].completed;
          const confirmation = await client.query(
            `SELECT id
             FROM job_completion_confirmations
             WHERE occurrence_id = $1
               AND confirmer_user_id = $2
               AND confirmer_role = $3`,
            [occurrence, userId, confirmerRole]
          );
          const confirmationId = confirmation.rows[0].id;
          if (confirmerRole === 'job_poster') {
            await client.query(
              `INSERT INTO notifications (
                 recipient_user_id, notification_type, title, body, reference_type,
                 reference_id, occurrence_id, dedupe_key
               )
               SELECT DISTINCT ja.employee_user_id, 'completion_confirmed',
                      'Job completion confirmed',
                      'The job poster confirmed completion for an occurrence.',
                      'job', $1, $2, 'completion-confirmed:' || $3::text
               FROM job_assignments AS ja
               WHERE ja.occurrence_id = $2
                 AND ja.status IN ('accepted', 'completed')
                 AND ja.employee_user_id <> $4
               ON CONFLICT (recipient_user_id, dedupe_key)
                 WHERE dedupe_key IS NOT NULL DO NOTHING`,
              [job, occurrence, confirmationId, userId]
            );
          } else {
            await client.query(
              `INSERT INTO notifications (
                 recipient_user_id, notification_type, title, body, reference_type,
                 reference_id, occurrence_id, dedupe_key
               )
               SELECT poster_user_id, 'completion_confirmed',
                      'Employee completion confirmed',
                      'An assigned employee confirmed completion for an occurrence.',
                      'job', id, $3, 'completion-confirmed:' || $2::text
               FROM jobs WHERE id = $1
               ON CONFLICT (recipient_user_id, dedupe_key)
                 WHERE dedupe_key IS NOT NULL DO NOTHING`,
              [job, confirmationId, occurrence]
            );
          }
          let jobStatus = beforeJobStatus;
          if (completed) {
            await writeHistory(client, {
              jobId: job,
              occurrenceId: occurrence,
              actorId: userId,
              eventType: 'occurrence_completed'
            });
            const statusResult = await client.query(
              'SELECT status FROM jobs WHERE id = $1',
              [job]
            );
            jobStatus = statusResult.rows[0].status;
            if (jobStatus === 'completed' && beforeJobStatus !== 'completed') {
              await writeHistory(client, {
                jobId: job,
                actorId: userId,
                eventType: 'job_completed'
              });
            }
            await client.query(
              `INSERT INTO notifications (
                 recipient_user_id, notification_type, title, body, reference_type,
                 reference_id, occurrence_id, dedupe_key
               )
               SELECT ja.employee_user_id, 'occurrence_completed',
                      'Occurrence completed',
                      'All required participants confirmed this occurrence.',
                      'job', $1, $2, 'occurrence-completed:' || $2::text
               FROM job_assignments AS ja
               WHERE ja.occurrence_id = $2
                 AND ja.status = 'completed'
               UNION
               SELECT poster_user_id, 'occurrence_completed',
                      'Occurrence completed',
                      'All required participants confirmed this occurrence.',
                      'job', id, $2, 'occurrence-completed:' || $2::text
               FROM jobs WHERE id = $1
               ON CONFLICT (recipient_user_id, dedupe_key)
                 WHERE dedupe_key IS NOT NULL DO NOTHING`,
              [job, occurrence]
            );
          }
          return {
            jobId: job,
            occurrenceId: occurrence,
            confirmed: true,
            occurrenceCompleted: completed,
            jobStatus: jobStatus.toUpperCase()
          };
        });
      } catch (error) {
        mapDatabaseError(error, 'confirm');
      }
    },

    async getCompletionStatus(userId, roles, jobId, occurrenceId) {
      const job = validateJobId(jobId);
      const occurrence = validateJobOccurrenceId(occurrenceId);
      const { rows } = await repository.query(
        `SELECT j.poster_user_id, j.status AS job_status,
                jo.status AS occurrence_status,
                EXISTS (
                  SELECT 1 FROM job_assignments AS ja
                  WHERE ja.occurrence_id = jo.id
                    AND ja.employee_user_id = $3
                    AND ja.status IN ('accepted', 'completed')
                ) AS is_assigned,
                EXISTS (
                  SELECT 1 FROM job_completion_confirmations AS cc
                  WHERE cc.occurrence_id = jo.id
                    AND cc.confirmer_role = 'job_poster'
                ) AS poster_confirmed,
                count(DISTINCT ja.employee_user_id)
                  FILTER (WHERE ja.status IN ('accepted', 'completed')) AS assigned_count,
                count(DISTINCT cc.confirmer_user_id)
                  FILTER (WHERE cc.confirmer_role = 'employee') AS confirmed_count
         FROM jobs AS j
         JOIN job_occurrences AS jo ON jo.job_id = j.id
         LEFT JOIN job_assignments AS ja ON ja.occurrence_id = jo.id
         LEFT JOIN job_completion_confirmations AS cc ON cc.occurrence_id = jo.id
         WHERE j.id = $1 AND jo.id = $2
         GROUP BY j.id, jo.id`,
        [job, occurrence, userId]
      );
      const row = rows[0];
      if (!row) throw new AuthError(404, 'occurrence_not_found', 'Occurrence not found');
      if (row.poster_user_id !== userId && !(roles.includes('employee') && row.is_assigned)) {
        throw new AuthError(404, 'occurrence_not_found', 'Occurrence not found');
      }
      return {
        jobId: job,
        occurrenceId: occurrence,
        jobStatus: row.job_status.toUpperCase(),
        occurrenceStatus: row.occurrence_status.toUpperCase(),
        posterConfirmed: row.poster_confirmed,
        assignedEmployees: Number(row.assigned_count),
        confirmedEmployees: Number(row.confirmed_count),
        completed: row.occurrence_status === 'completed'
      };
    },

    async generateOccurrences() {
      const due = await repository.query(
        `SELECT js.id
         FROM job_schedules AS js
         JOIN jobs AS j ON j.id = js.job_id
         WHERE js.active
           AND j.status = 'published'
           AND (js.ends_on IS NULL OR js.ends_on >= CURRENT_DATE)
         ORDER BY js.last_generated_at NULLS FIRST, js.starts_on, js.id
         LIMIT $1`,
        [config.generationBatchSize]
      );
      const report = { schedulesProcessed: 0, occurrencesCreated: 0, failures: 0 };
      for (const { id } of due.rows) {
        const generated = await repository.transaction(async (client) => {
          const result = await client.query(
            `SELECT js.id, js.job_id, js.frequency, js.interval_count,
                    js.days_of_week, js.starts_on, js.ends_on,
                    js.start_time::text, js.end_time::text, js.time_zone,
                    js.active, j.required_employees
             FROM job_schedules AS js
             JOIN jobs AS j ON j.id = js.job_id
             WHERE js.id = $1 AND js.active AND j.status = 'published'
             FOR UPDATE OF js, j SKIP LOCKED`,
            [id]
          );
          const schedule = result.rows[0];
          if (!schedule) return null;
          const now = new Date();
          const generation = await generateForSchedule(client, schedule, {
            now,
            horizonDays: config.occurrenceHorizonDays
          });
          const localToday = localDateString(now, schedule.time_zone);
          const generatedThrough = localDateString(
            new Date(now.getTime() + config.occurrenceHorizonDays * 24 * 60 * 60 * 1000),
            schedule.time_zone
          );
          await client.query(
            `UPDATE job_schedules
             SET last_generated_at = NOW(), last_generated_through = $2, updated_at = NOW()
             WHERE id = $1`,
            [schedule.id, generatedThrough]
          );
          if (schedule.ends_on && localToday > schedule.ends_on) {
            await client.query(
              'UPDATE job_schedules SET active = FALSE, updated_at = NOW() WHERE id = $1',
              [schedule.id]
            );
            const completed = await client.query(
              `UPDATE jobs
               SET status = 'completed', updated_at = NOW()
               WHERE id = $1
                 AND status = 'published'
                 AND NOT EXISTS (
                   SELECT 1 FROM job_schedules
                   WHERE job_id = $1 AND active
                 )
                 AND EXISTS (
                   SELECT 1 FROM job_occurrences
                   WHERE job_id = $1
                 )
                 AND NOT EXISTS (
                   SELECT 1 FROM job_occurrences
                   WHERE job_id = $1 AND status <> 'completed'
                 )
               RETURNING id`,
              [schedule.job_id]
            );
            if (completed.rows[0]) {
              await writeHistory(client, {
                jobId: schedule.job_id,
                eventType: 'job_completed'
              });
            }
          }
          return generation;
        });
        if (!generated) continue;
        report.schedulesProcessed += 1;
        report.occurrencesCreated += generated.created;
        report.failures += generated.failures;
      }
      return report;
    }
  };
}
