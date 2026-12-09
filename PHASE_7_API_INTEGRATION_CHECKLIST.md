# Phase 7 Mobile API Integration Checklist

This checklist records the backend contract verified before creating the Flutter
application. The API is mounted at `/api/v1`; the mobile client must use the
configured Express API and must not connect directly to PostgreSQL or Supabase.

## Authentication and account

- [x] `POST /auth/register` — public. Body: `fullName`, `email`, `mobileNumber`,
  `password`, `roles` (`JOB_POSTER`, `EMPLOYEE`, or both), optional `activeRole`,
  `placeName`, and, for employee accounts, `location` (`latitude`, `longitude`)
  and non-empty `categorySlugs`. Passwords must be at least 12 characters and
  no more than 72 UTF-8 bytes. Returns `{message, emailVerificationRequired}`;
  it does not issue tokens.
- [x] `POST /auth/verify-email` — public. Body `{token}`; returns `{message}`.
- [x] `POST /auth/resend-verification` — public. Body `{email}`; returns a
  non-enumerating `{message}`.
- [x] `POST /auth/login` — public. Body `{identifier, password}`; returns
  `{accessToken, refreshToken, tokenType, expiresIn, user}`.
- [x] `POST /auth/refresh` — public. Body `{refreshToken}`; returns rotated
  `{accessToken, refreshToken, tokenType, expiresIn, user}`. Refresh rotates
  tokens; coordinate refresh requests single-flight and atomically persist the
  replacement token pair. Reuse of a rotated token revokes its session family.
- [x] `POST /auth/logout` — authenticated. Body `{refreshToken}`; returns
  `{message}`. `POST /auth/logout-all` — authenticated; revokes all sessions.
- [x] `POST /auth/forgot-password` and `POST /auth/reset-password` — public.
  Reset body `{token, password}`; both responses are non-enumerating or
  confirmation `{message}` objects.
- [x] `POST /auth/switch-role` — authenticated. Body `{activeRole}`; returns
  `{accessToken, tokenType, expiresIn, activeRole}`. Replace the access token
  and then fetch the profile.
- [x] `GET /users/me` — authenticated; returns `{user}`. Profile includes
  identity, active/available roles, email/mobile verification flags, place name,
  employee categories, availability, and optional coordinates.
- [x] `PATCH /users/me` — authenticated. Only `fullName`, `email`,
  `mobileNumber`, and `placeName` are editable. Email changes require
  verification and revoke active sessions.
- [x] `POST /users/me/password` — authenticated. Body
  `{currentPassword, newPassword}`; changing a password revokes sessions.

Use the `Authorization: Bearer <accessToken>` header on protected requests.
Store access and refresh tokens only in platform-backed secure storage, never
logs, preferences, analytics, push payloads, or source-controlled files.

## Categories, jobs, and employee workflows

- [x] `GET /categories` — public; returns `{categories: [{id, name}]}`.
- [ ] `GET /categories/:categoryId` — public; returns `{category: {id, name}}`.
- [x] `POST /jobs` — Job Poster role. Body fields: `title`, `categoryId`,
  `description`, `requiredEmployees`, `location`, `address`, optional general
  `areaName`, and `jobType`. `one_time` requires future `startAt` and `endAt`
  ISO timestamps with explicit timezone offsets. `daily`/`periodic` require
  `recurrence` with `frequency`, `intervalCount`, `startsOn`, optional
  `endsOn`, local `startTime`/`endTime`, IANA `timeZone`, and `daysOfWeek` for
  weekly schedules. Returns `{jobId, status}`.
- [x] `GET /jobs/my-posted` — Job Poster role; paginated
  `{jobs, page, limit, total}`.
- [x] `GET /jobs/:jobId` — owner-only posted detail, wrapped in `{job}`.
  Includes the poster's private address and exact location.
- [x] `GET /jobs/:jobId/details` — authenticated job detail, wrapped in
  `{job}`. Public information excludes the street address and exact location;
  private address/contact fields are returned only to the poster or an
  authorized accepted employee.
- [x] `PATCH /jobs/:jobId` — owner-only; edits only `title`, `description`,
  `address`, `areaName`, and `status` (`PUBLISHED`/`PAUSED`). Address cannot be
  changed after an employee accepts an occurrence.
- [x] `POST /jobs/:jobId/cancel` — owner-only; cancellation remains subject to
  server-side state and schedule rules.
- [ ] `GET /jobs/:jobId/occurrences` and
  `GET /jobs/:jobId/occurrences/:occurrenceId` — authenticated; occurrence
  detail is wrapped in `{occurrence}`.
- [x] `GET /jobs/:jobId/history` — owner-only, paginated `{events, page, limit,
  total}`.
- [x] `PATCH /users/me/availability` — Employee role. Body
  `{availabilityStatus: "available" | "unavailable"}`.
- [x] `GET /jobs/available` — Employee role. Supports `radiusKm` of 5, 10, 20,
  or 30; optional category slug `categoryId`, `date` (`YYYY-MM-DD`), `page`,
  and `limit`. Returns `{jobs, page, limit, hasMore}` with rounded distance and
  no address or exact coordinates. Discovery is server-authoritative and
  requires employee location, availability, and a matching category.
- [x] `POST /jobs/:jobId/occurrences/:occurrenceId/accept` — Employee role;
  returns assignment/occurrence identifiers and authoritative capacity counts.
- [x] `GET /jobs/my-accepted` and
  `GET /jobs/my-accepted/:assignmentId` — Employee role; list/detail of the
  authenticated employee's accepted or completed assignments.
- [x] `POST /jobs/:jobId/occurrences/:occurrenceId/withdraw` — Employee role.
  Optional body `{reason}`. Eligibility and the 24-hour cutoff are enforced by
  the API/database.
- [x] `GET /jobs/:jobId/occurrences/:occurrenceId/completion-status` and
  `POST /jobs/:jobId/occurrences/:occurrenceId/confirm-completion` — poster or
  assigned employee. The server controls participant authorization and final
  completion status.

Treat API status, availability, acceptance counts, withdrawal eligibility, and
completion as authoritative. Do not infer or locally grant access based on
cached state. Handle JSON errors in `{error, code?}` form and distinguish
authentication, authorization, validation, inaccessible-resource, and
conflict/state errors.

## Notifications and device registration

- [x] `GET /notifications` — authenticated, paginated; optional
  `unreadOnly=true|false`; returns `{notifications, page, limit, total}`.
- [x] `GET /notifications/unread-count` returns `{unreadCount}`.
- [x] `PATCH /notifications/:notificationId/read` and
  `PATCH /notifications/read-all` mark only the authenticated user's
  notifications read.
- [x] `POST /devices/register` — authenticated. Body `{deviceToken, platform,
  deviceIdentifier?, appVersion?, description?}`. Android uses `ANDROID`.
  Returns `{device}` with safe metadata and a token suffix only.
- [ ] `GET /devices` lists only the authenticated user's devices; responses
  never return the device token.
- [x] `DELETE /devices/:deviceId` deactivates only that user's device.
- [x] Device registration may return HTTP 503 with
  `device_storage_unavailable` until backend `DEVICE_TOKEN_ENCRYPTION_KEY` is
  configured. Surface that failure; do not treat it as successful registration.
- [x] FCM payloads contain safe copy and notification/job/occurrence
  identifiers, not addresses, coordinates, contacts, access tokens, or other
  secrets. Treat notification IDs idempotently and fetch details through the
  authenticated API.

## Remaining limitations and configuration gaps

- The app does not expose a standalone category-detail or occurrence-list/detail
  screen flow; it uses category lists and returned job/assignment occurrence
  data instead.
- Device listing (`GET /devices`) is not included in the mobile UI.
- No Firebase Android client configuration (`google-services.json` / FlutterFire
  options) is committed. Push is optional and is enabled only with local
  `--dart-define` values.
- No Android emulator executable or configured AVD is available for runtime
  interaction testing.
- The API does not expose an endpoint to update employee coordinates or
  categories after registration. Profile editing must not imply these fields
  were saved; changing them requires backend/API work outside this phase.
- No map/geocoding provider contract or mobile Firebase client configuration
  was verified. Do not invent configuration, provision a Firebase project, or
  include Firebase server credentials in the client.
- No live production API or Firebase integration test was performed.

## Privacy and platform boundaries

- Request location permission only when needed for employee registration or
  discovery; use foreground access only and do not implement background
  tracking.
- Do not display or persist private addresses and contacts unless the API
  returns them to the currently authorized poster or accepted employee.
- Never connect the mobile app directly to PostgreSQL/Supabase. Firebase
  service-account credentials and all server-side secrets remain on the backend.
