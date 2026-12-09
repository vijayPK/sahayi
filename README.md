# Sahayi

Production-oriented Node.js and Express API scaffold for the Sahayi job platform.

## Requirements

- Node.js 20 or newer
- Supabase PostgreSQL with PostGIS enabled

## Setup

1. Copy `.env.example` to `.env` locally.
2. Configure provider secrets through local environment variables or hosting-provider secret settings.
3. Install dependencies: `npm install`
4. Configure a local PostgreSQL database with PostGIS (see below).
5. Run migrations: `npm run migrate`
6. Seed initial categories: `npm run seed:categories`
7. Start the API: `npm run dev`

Never use a production database for local tests. Keep `.env` files and all real credentials out of Git.

## PostgreSQL and Supabase

The backend uses the `pg` PostgreSQL driver. Set either:

- `DATABASE_URL` as the primary connection method; or
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` together as a fallback.

When `DATABASE_URL` is set, the individual connection fields are ignored. `DB_SSL` defaults to enabled in production and disabled in development; production rejects disabled TLS. Use TLS for Supabase; for a local PostgreSQL installation set `DB_SSL=false`. If the connection URL specifies `sslmode`, use `verify-full` in production and never disable certificate verification.

`DB_POOL_MAX` limits pooled connections. `DB_CONNECTION_TIMEOUT` is the connection timeout in milliseconds. Both have conservative defaults and can be overridden through the environment.

Before migrating a Supabase project:

1. In Supabase Dashboard, open **Database > Extensions** and enable **PostGIS**.
2. Configure the API's database environment variables in the backend's secret store.
3. Use a disposable/local database to test migrations first.
4. Check pending migrations with `npm run migrate:status`.
5. Apply migrations with `npm run migrate` only after reviewing the target database and pending changes.

The migration runner verifies extensions required by pending migrations before executing SQL. If PostGIS is missing, it stops and directs the operator to enable it in the Supabase dashboard; it does not try to enable PostGIS itself.

## Database commands

- `npm run migrate` — apply pending, transaction-wrapped migrations in filename order.
- `npm run migrate:status` — display applied and pending migration files.
- `npm run seed:categories` — idempotently insert initial job categories without changing existing activation states.
- `npm test` — run unit tests. Database integration tests clearly report when they are not configured.
- `npm run test:integration` — run database/PostGIS and job concurrency tests against a disposable loopback database.
- `npm run jobs:generate-occurrences` — generate upcoming occurrences for active recurring jobs; schedule this command with the hosting provider's job scheduler.
- `npm run worker:notifications` — run the independent FCM delivery worker.
- `npm run devices:encrypt-legacy-tokens` — encrypt existing device tokens after migration 005 and before starting the notification worker.

Integration tests require `TEST_DATABASE_URL` pointed at `localhost`, `127.0.0.1`, or `::1`; remote database hosts are rejected. The database/PostGIS test uses `RUN_DB_INTEGRATION_TESTS=true`; job concurrency requires `RUN_JOB_INTEGRATION_TESTS=true`; notification outbox concurrency requires `RUN_NOTIFICATION_INTEGRATION_TESTS=true`. Apply migrations 001–005 to a disposable database first. Tests create and clean up their own fixtures, use mocked FCM, and never apply migrations or send real pushes.

## Database schema

The initial migration creates the base user and role tables. Forward migrations add user/employee profiles, categories, jobs, schedules and independent occurrences, assignments, completion confirmations, notifications, device tokens, per-device notification deliveries, job history, verification tokens, admin configuration, and authentication sessions/rate-limit buckets.

Spatial data uses PostGIS `geography(Point, 4326)` columns and GiST indexes. `find_nearby_job_occurrences` accepts only 5, 10, 20, or 30 km radii and returns rounded distance and public job fields without address or exact coordinates. Job acceptance, withdrawal, and completion-confirmation operations use database functions with row locking and eligibility checks. The API must call these functions rather than inserting assignments directly.

Row-level security is enabled on application tables without client-access policies. All clients should use the Express API; do not connect browser/mobile clients directly to PostgreSQL. The backend database role must be authorized to perform API operations.

## Health check

`GET /health` runs a database query and checks whether PostGIS is available. It returns a generic unhealthy response when either check fails and does not include database connection details.

## Common database troubleshooting

- **Connection refused or timeout:** confirm host, port, database name, and provider availability; do not paste connection strings into logs or issue reports.
- **TLS errors:** use `DB_SSL=true` for Supabase and verify the configured connection endpoint. Use `DB_SSL=false` only for local development.
- **Missing PostGIS:** enable it in Supabase Dashboard under **Database > Extensions**, then recheck migration status.
- **Migration failed:** the failed migration is rolled back and is not recorded as applied. Review the migration and database error code before retrying.
- **Pool exhaustion:** review query lifetimes and adjust `DB_POOL_MAX` to fit the hosting provider's connection limits.

## API

- `GET /health` - service health check
- `GET /api/v1` - API metadata
- `POST /api/v1/auth/register` - create a job-poster and/or employee account and send email verification
- `POST /api/v1/auth/verify-email` - consume an email verification token
- `POST /api/v1/auth/resend-verification` - request another verification email
- `POST /api/v1/auth/login` - sign in with an email address or international mobile number
- `POST /api/v1/auth/refresh` - rotate a refresh token
- `POST /api/v1/auth/logout` and `/api/v1/auth/logout-all` - revoke one or all sessions
- `POST /api/v1/auth/forgot-password` and `/api/v1/auth/reset-password` - request and complete a password reset
- `POST /api/v1/auth/switch-role` - switch between roles assigned to the signed-in user
- `GET /api/v1/users/me` and `PATCH /api/v1/users/me` - read/update the signed-in user's profile
- `POST /api/v1/users/me/password` - change the signed-in user's password
- `GET /api/v1/categories` and `GET /api/v1/categories/:categoryId` - list/look up active job categories
- `POST /api/v1/jobs` - publish a one-time or recurring job (Job Poster)
- `GET /api/v1/jobs/my-posted` and `GET /api/v1/jobs/:jobId` - view your posted jobs (Job Poster)
- `GET /api/v1/jobs/:jobId/history` - view owner-only job history (Job Poster)
- `PATCH /api/v1/jobs/:jobId` and `POST /api/v1/jobs/:jobId/cancel` - update, pause, publish, or cancel your job (Job Poster)
- `GET /api/v1/jobs/available` - discover eligible nearby occurrences (Employee)
- `PATCH /api/v1/users/me/availability` - set Employee availability to `available` or `unavailable`
- `POST /api/v1/jobs/:jobId/occurrences/:occurrenceId/accept` and `/withdraw` - accept/withdraw an assignment (Employee)
- `GET /api/v1/jobs/my-accepted` and `/api/v1/jobs/my-accepted/:assignmentId` - view your accepted/completed assignments (Employee)
- `GET /api/v1/jobs/:jobId/details`, `/occurrences`, and `/occurrences/:occurrenceId` - view public job/occurrence information; private address/contact data is restricted to the poster and assigned employees
- `POST /api/v1/jobs/:jobId/occurrences/:occurrenceId/confirm-completion` and `GET .../completion-status` - confirm/inspect completion as a poster or assigned employee
- `GET /api/v1/notifications` and `PATCH /api/v1/notifications/:notificationId/read` - list your notifications and mark one read
- `GET /api/v1/notifications/unread-count` and `PATCH /api/v1/notifications/read-all` - read inbox count or mark all your notifications read
- `POST /api/v1/devices/register`, `GET /api/v1/devices`, and `DELETE /api/v1/devices/:deviceId` - register/list/deactivate your own push devices

### Job and employee workflows

Job creation accepts `title`, `categoryId` (an active category slug), `description`, `requiredEmployees`, `location` (`latitude`, `longitude`), `address`, optional general `areaName`, and `jobType`. `one_time` jobs require future `startAt`/`endAt` ISO timestamps with explicit timezone offsets. `daily` and `periodic` jobs use `recurrence` with `frequency`, `startsOn`, optional `endsOn`, local `startTime`/`endTime`, and an IANA `timeZone`. Weekly schedules also require `daysOfWeek` using Sunday=0 through Saturday=6; monthly schedules use the day-of-month from `startsOn` and skip months that do not contain that day. Recurring schedules preserve local wall-clock time across DST; nonexistent local times are recorded as generation failures, and ambiguous times resolve to the earlier instant.

Example one-time request:

```json
{
  "title": "Office cleaning",
  "categoryId": "cleaner",
  "description": "Clean a shared office.",
  "requiredEmployees": 2,
  "location": { "latitude": 40.7, "longitude": -74.0 },
  "address": "10 Example Street",
  "areaName": "Central district",
  "jobType": "one_time",
  "startAt": "2027-01-02T09:00:00-05:00",
  "endAt": "2027-01-02T12:00:00-05:00"
}
```

Job status values are `DRAFT`, `PUBLISHED`, `PAUSED`, `CANCELLED`, and `COMPLETED`; occurrence statuses are `OPEN`, `FILLED`, `CANCELLED`, and `COMPLETED`. Creation publishes only after its occurrence/schedule is stored in the same transaction. Acceptance uses the row-locked database function, so simultaneous requests cannot exceed capacity. Employees must set availability and have a profile location and matching category to appear in discovery. Discovery supports 5, 10, 20, or 30 km radius, category/date filters, and pagination; public results omit the street address and exact coordinates.

An accepted employee may withdraw up to (and including) 24 hours before the occurrence. The poster and every active assigned employee must confirm completion before an occurrence is completed; the parent job becomes completed when its completion rule is met. Job history and notification records are written transactionally. Notifications are available in the in-app inbox independently of their per-device push-delivery state. Common operation errors use `400` for invalid input, `401` for missing/invalid authentication, `403` for role/eligibility failures, `404` for inaccessible resources, `409` for state/capacity conflicts, and `422` for valid input that cannot be applied in the current state.

### Firebase push notifications and workers

The API writes an outbox delivery for each active registered device in the same transaction that creates its in-app notification. Each delivery tracks channel, status, attempts, retry time, processing lease, provider message ID, and a safe error category. The inbox record is never marked failed because a push attempt fails. Delivery is at-least-once: a worker crash after Firebase accepts a message but before the database update can result in a retry, so clients must treat the notification ID as an idempotency key. A `sent` status means Firebase accepted the message, not that a device displayed it.

Configure `FCM_ENABLED=true`, `FIREBASE_PROJECT_ID`, and either service-account `FIREBASE_CLIENT_EMAIL` plus `FIREBASE_PRIVATE_KEY`, or `FIREBASE_USE_APPLICATION_DEFAULT=true` with the hosting provider's workload identity/application credentials. Escaped `\n` sequences in `FIREBASE_PRIVATE_KEY` are converted to newlines. Never add a service-account JSON file or credentials to the repository. The API can start locally without FCM configuration; in production `/ready` reports not-ready until FCM and device-token encryption are configured.

Set `DEVICE_TOKEN_ENCRYPTION_KEY` to a base64-encoded random 32-byte key. Device tokens are encrypted with AES-256-GCM in PostgreSQL and use a keyed fingerprint for uniqueness; API responses expose only a short suffix. After applying migration 005 to an existing database, run `npm run devices:encrypt-legacy-tokens` with that key before starting the worker. Keep the key stable and backed up in the secret store; key rotation requires a planned re-encryption procedure.

Device registration is authenticated and accepts `deviceToken`, `platform` (`ANDROID`, `IOS`, or `WEB`), and optional `deviceIdentifier`, `appVersion`, and `description`. The authenticated identity owns the device; client-supplied user IDs are rejected. Re-registering the same token refreshes its record, while a changed token for the same device identifier deactivates the previous token. A token registered to another authenticated account is reassigned, and pending deliveries for its former owner are stopped.

Relevant events include matching-job publication (active employees in the matching category and within 5 km), accepted/full occurrences, job updates to accepted employees, withdrawals, cancellations, completion confirmations, and completed occurrences. Push copy is selected from server-owned templates and contains only notification/job/occurrence identifiers and navigation destinations; it excludes addresses, coordinates, contacts, and credentials. Clients must fetch authorized details from the API.

Run `npm run worker:notifications` as a separate process. It claims bounded batches with PostgreSQL `FOR UPDATE SKIP LOCKED`, uses a processing lease for crash recovery, and polls at `FCM_POLL_INTERVAL_MS`. Transient provider failures use bounded exponential backoff; permanent payload errors fail immediately, and unregistered tokens are deactivated. `FCM_MAX_RETRIES`, `FCM_BATCH_SIZE`, `FCM_PROCESSING_LOCK_SECONDS`, and `FCM_RETRY_BASE_DELAY_MS` configure these limits. The worker exposes a minimal `/health` endpoint on `FCM_WORKER_HEALTH_PORT` (default 9090) and handles SIGINT/SIGTERM after in-flight work.

In production, set `NOTIFICATION_WORKER_DATABASE_URL` to a separate database role on the same database. Restrict its grants to `SELECT`/`UPDATE` on `notification_deliveries`, reads of the required notification/device-token columns, and updates to notification push-summary and device active-state columns. The role needs `BYPASSRLS` for these narrowly granted tables because application tables intentionally have no end-user RLS policies; do not grant it access to unrelated user/profile tables. The API and worker remain separate processes.

`npm run jobs:generate-occurrences` is safe to invoke repeatedly and concurrently: schedules are claimed with `SKIP LOCKED`, scheduler cursors rotate work across bounded batches, and `(job_id, scheduled_start)` is unique. It only creates future occurrences within the configured horizon and never assigns employees. A hosting scheduler may invoke the command on an interval; no scheduler resource is created by this repository phase. The command exits nonzero and emits a structured error event if generation fails.

Local automated tests mock Firebase. Database locking tests require a disposable loopback PostgreSQL/PostGIS database with migrations 001–005. No production Firebase project, test device, or database is contacted by the test suite unless explicitly configured.

## Security

Never commit real credentials or `.env` files. Rotate credentials previously exposed in chat or source control.

### Authentication configuration and behavior

Set `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `RATE_LIMIT_SECRET` to distinct random values of at least 32 bytes. `JWT_ACCESS_EXPIRY` and `JWT_REFRESH_EXPIRY` accept positive durations such as `15m` and `7d`; `JWT_ISSUER` and `JWT_AUDIENCE` bind tokens to this API/client. Do not reuse the database password or provider API keys as signing secrets. In production, also configure `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, and an HTTPS `APP_PUBLIC_URL`; email delivery fails explicitly when the provider is unavailable.

Registration accepts uppercase `JOB_POSTER` and/or `EMPLOYEE` roles only; administrator assignment is never accepted from a public request. Employee registration must include a valid `location` (`latitude`, `longitude`) and active `categorySlugs`. New accounts must verify their email before signing in. Passwords must be at least 12 characters and no more than 72 UTF-8 bytes to avoid bcrypt truncation.

Access tokens are signed JWTs and are checked against the current account and token version on authenticated requests. Refresh JWTs are stored only as SHA-256 digests, rotated on use, and tied to a session family; reuse revokes that family. Logout-all and password changes invalidate existing access tokens and refresh sessions. Rate limits use keyed hashes in PostgreSQL, not raw email/mobile identifiers. Configure `TRUST_PROXY_HOPS` to match the trusted reverse-proxy chain (the default is one hop in production and zero otherwise) so IP-based limits use the client address set by the trusted proxy.

The Brevo verification/reset links point to `/verify-email` and `/reset-password` on `APP_PUBLIC_URL`; the frontend must implement those pages and submit the token to the corresponding API endpoint. Password-reset and verification requests return generic messages for unknown accounts. An email-provider failure is returned as a service error; after a registration has committed, the user can request another verification email.

No mobile OTP endpoint is exposed. The code only includes an internal provider-verification interface and persistence for a trusted provider adapter; Firebase/SMS proof verification and the associated user-facing flow are not implemented. Do not mark a mobile number verified based on client-submitted data.

Refresh tokens are returned in JSON rather than set as cookies. Clients must use secure storage appropriate to their platform and must not put refresh tokens in URLs or logs. Do not store browser refresh tokens in `localStorage`.

### React web frontend

The responsive React/TypeScript application is in [`frontend/`](./frontend/README.md). Use Node.js 20.19 or newer for the frontend toolchain. From that directory, run `npm install`, copy `.env.example` to `.env.local`, configure `VITE_API_BASE_URL` to the API's `/api/v1` URL, and run `npm run dev`. The default local API URL is `http://localhost:10000/api/v1`.

Run `npm test`, `npm run lint`, `npm run typecheck`, and `npm run build` from `frontend/` to validate and build the web application. Browser access tokens remain in memory; a page reload requires signing in again. The API does not currently support editing employee coordinates/categories or provide map/geocoding, and browser push notifications are not configured. See the [API integration checklist](./PHASE_6_API_INTEGRATION_CHECKLIST.md) for additional contract constraints.

### Flutter Android app

The Android-only Flutter application is in [`mobile/`](./mobile/). Install Flutter with Dart 3.9 or newer and an Android SDK, then run `flutter pub get`, `flutter analyze`, and `flutter test` from that directory. Launch it on an Android emulator with `flutter run --target lib/main.dart`; explicitly using forward slashes in the target avoids a Windows path issue in the current Android Gradle build integration. The default API URL points to `http://10.0.2.2:10000/api/v1`. Override it with `--dart-define=API_BASE_URL=https://your-api.example/api/v1` when using a different API. Cleartext HTTP is enabled only for debug builds to support the local emulator URL.

Firebase push notifications are optional. To enable them, pass the Android Firebase client options with `--dart-define=FIREBASE_API_KEY=...`, `FIREBASE_APP_ID=...`, `FIREBASE_MESSAGING_SENDER_ID=...`, `FIREBASE_PROJECT_ID=...`, and optionally `FIREBASE_STORAGE_BUCKET=...`. Use local build configuration or a secret manager for real values; do not commit Firebase configuration secrets or service-account credentials. The app does not bundle a Firebase service-account file.

### Angular Admin Portal

The protected Angular administrator client is in [`admin/`](./admin/). It requires Node.js 20 or newer, uses Angular 22.3.0 and TypeScript 6.0.2, and connects only to the existing Express API.

From `admin/`, run `npm install`, `npm start`, `npm test`, `npm run lint`, `npm run typecheck`, and `npm run build`. Development API configuration is in `src/environments/environment.development.ts`; production uses `src/environments/environment.ts` and must be configured with the intended same-origin or HTTPS API path. Do not place credentials or tokens in frontend environment files.

The portal implements administrator login validation, protected navigation, token refresh/logout, current-profile display, read-only category browsing, and explicit backend-dependency pages. It intentionally does not create fake dashboard totals or administrative actions. The backend currently lacks administrator provisioning and administrator-only user/category/job/dashboard/report/audit APIs. See [PHASE_8_API_INTEGRATION_CHECKLIST.md](./PHASE_8_API_INTEGRATION_CHECKLIST.md).

### Phase 9 validation commands

Run the backend unit and integration suites from the repository root:

- `npm test`
- `npm run lint`
- `npm run test:integration`

The three database integration suites require a disposable loopback PostgreSQL/PostGIS database. Set `TEST_DATABASE_URL` only to `localhost`, `127.0.0.1`, or `::1`, ensure it differs from `DATABASE_URL`, apply migrations 001–005, and enable the matching `RUN_*_INTEGRATION_TESTS=true` flags. Never point these tests at Supabase or a real user database.

From `frontend/`, run `npm test`, `npm run lint`, `npm run typecheck`, and `npm run build`. From `admin/`, run `npm test`, `npm run lint`, `npm run typecheck`, and `npm run build`. From `mobile/`, run `dart format --output=none --set-exit-if-changed lib test`, `flutter analyze`, `flutter test`, and `flutter build apk --debug --target lib/main.dart`.