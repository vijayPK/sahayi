import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const schema = await fs.readFile(
  new URL('../migrations/002_platform_schema.sql', import.meta.url),
  'utf8'
);
const authSchema = await fs.readFile(
  new URL('../migrations/003_auth_sessions.sql', import.meta.url),
  'utf8'
);
const jobOperationsSchema = await fs.readFile(
  new URL('../migrations/004_job_operations.sql', import.meta.url),
  'utf8'
);
const notificationDeliverySchema = await fs.readFile(
  new URL('../migrations/005_notification_delivery.sql', import.meta.url),
  'utf8'
);

test('forward migration includes all required domain entities', () => {
  const tables = [
    'user_profiles',
    'employee_profiles',
    'job_categories',
    'employee_categories',
    'jobs',
    'job_schedules',
    'job_occurrences',
    'job_assignments',
    'job_completion_confirmations',
    'notifications',
    'device_tokens',
    'job_history',
    'verification_tokens',
    'admin_configurations'
  ];

  for (const table of tables) {
    assert.match(schema, new RegExp(`CREATE TABLE ${table} \\(`));
  }
});

test('schema relationships and uniqueness constraints are declared', () => {
  assert.match(schema, /user_id UUID PRIMARY KEY REFERENCES users\(id\)/);
  assert.match(schema, /poster_user_id UUID NOT NULL REFERENCES users\(id\)/);
  assert.match(schema, /category_slug TEXT NOT NULL REFERENCES job_categories\(slug\)/);
  assert.match(schema, /UNIQUE \(job_id, scheduled_start\)/);
  assert.match(schema, /UNIQUE \(occurrence_id, employee_user_id\)/);
  assert.match(schema, /token_hash TEXT NOT NULL UNIQUE/);
});

test('location columns and matching use indexed geography and bounded radii', () => {
  assert.equal((schema.match(/location geography\(Point, 4326\)/g) || []).length, 2);
  assert.match(schema, /USING GIST \(location\)/);
  assert.match(schema, /ST_DWithin\(j\.location, ep\.location, p_radius_km \* 1000\)/);
  assert.match(schema, /p_radius_km NOT IN \(5, 10, 20, 30\)/);
});

test('assignment uniqueness and acceptance locking prevent over-assignment', () => {
  assert.match(schema, /UNIQUE \(occurrence_id, employee_user_id\)/);
  assert.match(schema, /FOR UPDATE OF jo/);
  assert.match(schema, /accepted_count >= target\.required_employees/);
  assert.match(schema, /CREATE TRIGGER job_assignments_enforce_capacity/);
});

test('published jobs require occurrences and matching recurring schedules', () => {
  assert.match(schema, /CREATE CONSTRAINT TRIGGER jobs_require_schedule_when_published/);
  assert.match(schema, /An active job poster role is required to publish a job/);
  assert.match(schema, /A published job must have at least one occurrence/);
  assert.match(schema, /Daily jobs require an active daily schedule/);
  assert.match(schema, /Periodic jobs require an active weekly or monthly schedule/);
});

test('database functions enforce withdrawal timing and bilateral completion', () => {
  assert.match(schema, /CREATE OR REPLACE FUNCTION withdraw_job_assignment/);
  assert.match(schema, /target\.scheduled_start - INTERVAL '24 hours'/);
  assert.match(schema, /CREATE OR REPLACE FUNCTION confirm_job_completion/);
  assert.match(schema, /confirmer_role = 'job_poster'/);
  assert.match(schema, /confirmer_role = 'employee'/);
  assert.match(schema, /IF all_confirmed THEN/);
});

test('discovery function does not return private address or exact coordinates', () => {
  const functionSql = schema.slice(schema.indexOf('CREATE OR REPLACE FUNCTION find_nearby_job_occurrences'));
  const returnColumns = functionSql.slice(
    functionSql.indexOf('RETURNS TABLE'),
    functionSql.indexOf('LANGUAGE plpgsql')
  );
  assert.doesNotMatch(returnColumns, /\b(address|location)\b/i);
});

test('database business functions are not executable by PUBLIC by default', () => {
  assert.match(schema, /REVOKE EXECUTE ON FUNCTION accept_job_occurrence\(UUID, UUID\) FROM PUBLIC/);
  assert.match(schema, /REVOKE EXECUTE ON FUNCTION find_nearby_job_occurrences\(UUID, INTEGER\) FROM PUBLIC/);
});

test('migration requires PostGIS to be enabled before schema changes', () => {
  assert.match(schema, /IF NOT EXISTS \(SELECT 1 FROM pg_extension WHERE extname = 'postgis'\)/);
  assert.match(schema, /Supabase Dashboard > Database > Extensions/);
});

test('application tables have row-level security enabled by default', () => {
  const tables = [
    'users',
    'roles',
    'user_roles',
    'user_profiles',
    'employee_profiles',
    'job_categories',
    'employee_categories',
    'jobs',
    'job_schedules',
    'job_occurrences',
    'job_assignments',
    'job_completion_confirmations',
    'notifications',
    'device_tokens',
    'job_history',
    'verification_tokens',
    'admin_configurations'
  ];

  for (const table of tables) {
    assert.match(schema, new RegExp(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`));
  }
});

test('authentication migration adds normalized identities, token metadata, and hashed sessions', () => {
  assert.match(authSchema, /CREATE UNIQUE INDEX users_normalized_email_unique_idx/);
  assert.match(authSchema, /CREATE UNIQUE INDEX users_normalized_mobile_unique_idx/);
  assert.match(authSchema, /Cannot add normalized email uniqueness/);
  assert.match(authSchema, /Cannot add normalized mobile uniqueness/);
  assert.match(authSchema, /ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0/);
  assert.match(authSchema, /token_hash TEXT NOT NULL UNIQUE CHECK \(token_hash ~ '\^\[a-f0-9\]\{64\}\$'\)/);
  assert.match(authSchema, /replaced_by_session_id UUID REFERENCES auth_sessions\(id\)/);
  assert.match(authSchema, /ALTER TABLE auth_sessions ENABLE ROW LEVEL SECURITY/);
  assert.match(authSchema, /ALTER TABLE auth_rate_limits ENABLE ROW LEVEL SECURITY/);
});

test('job operations migration preserves withdrawal reasons and enforces the cutoff in PostgreSQL', () => {
  assert.match(jobOperationsSchema, /ADD COLUMN withdrawal_reason TEXT/);
  assert.match(jobOperationsSchema, /CREATE INDEX job_occurrences_job_start_idx/);
  assert.match(jobOperationsSchema, /CREATE OR REPLACE FUNCTION withdraw_job_assignment/);
  assert.match(jobOperationsSchema, /PERFORM 1 FROM jobs WHERE id = target_job_id FOR UPDATE/);
  assert.match(jobOperationsSchema, /NOW\(\) > target\.scheduled_start - INTERVAL '24 hours'/);
  assert.match(jobOperationsSchema, /target\.job_status IN \('cancelled', 'completed'\)/);
});

test('notification migration adds idempotent deliveries, encrypted-token metadata, and transactional enqueueing', () => {
  assert.match(notificationDeliverySchema, /CREATE TABLE notification_deliveries/);
  assert.match(notificationDeliverySchema, /UNIQUE \(notification_id, device_token_id, channel\)/);
  assert.match(notificationDeliverySchema, /notifications_recipient_dedupe_idx/);
  assert.match(notificationDeliverySchema, /ADD COLUMN token_hash TEXT/);
  assert.match(notificationDeliverySchema, /ADD COLUMN occurrence_id UUID REFERENCES job_occurrences/);
  assert.match(notificationDeliverySchema, /CHECK \(platform IN \('android', 'ios', 'web'\)\)/);
  assert.match(notificationDeliverySchema, /CREATE TRIGGER notifications_enqueue_fcm_delivery/);
  assert.match(notificationDeliverySchema, /dt\.token_hash IS NOT NULL/);
});
