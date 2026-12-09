# Phase 6 API Integration Checklist

This checklist is based on the Express routes, validators, and service response shaping inspected before React implementation. Integration status reflects the completed Phase 6 frontend; all routes below are mounted under `/api/v1` unless marked otherwise.

## Repository findings

- The repository contains the Express API, migrations, scripts, tests, and phase reports. No React/Vite, Flutter, Angular, or Spring Boot application exists in the current worktree.
- Existing branch: `feature/production-readiness`. Existing API/frontend work is uncommitted; preserve it and do not commit or push during Phase 6.
- The frontend will be isolated in `frontend/`; no backend business logic or migration changes are in scope.

## Available API contracts

| Area | Endpoint and contract | Backend status | React integration |
|---|---|---|---|
| Auth | `POST /auth/register`: `fullName`, `email`, `mobileNumber`, `password`, `roles` (`JOB_POSTER`/`EMPLOYEE`), optional `activeRole`, `placeName`; Employee requires numeric `location.latitude/longitude` and `categorySlugs`. Returns verification-required message; no tokens until email verification. | Implemented | Integrated |
| Auth | `POST /auth/login`: `{ identifier, password }`; returns `accessToken`, `refreshToken`, `tokenType`, `expiresIn`, `user`. | Implemented | Integrated |
| Auth | `POST /auth/verify-email` `{ token }`; `POST /auth/resend-verification` `{ email }`; `POST /auth/forgot-password` `{ email }`; `POST /auth/reset-password` `{ token, password }`. Email links target `/verify-email?token=...` and `/reset-password?token=...`. | Implemented | Integrated |
| Auth | `POST /auth/refresh` `{ refreshToken }`; rotates and returns both tokens plus `user`. `POST /auth/logout` `{ refreshToken }` requires access-token auth; `POST /auth/logout-all` revokes all sessions. | Implemented; JSON tokens, no cookie flow | Refresh and current-device logout are integrated with memory-only browser tokens; logout-all is not exposed in the UI |
| Roles | `POST /auth/switch-role` `{ activeRole: "JOB_POSTER" \| "EMPLOYEE" }`; returns a new access token, token type, expiry, and active role (not a new refresh token or user object). `GET /users/me` returns current user state. | Implemented | Integrated; profile is fetched after switching |
| Profile | `GET /users/me` returns identity, roles, active role, verification/availability, place name, employee categories, and own location. `PATCH /users/me` supports only `fullName`, `email`, `mobileNumber`, and `placeName`. `POST /users/me/password` supports `currentPassword` and `newPassword`. | Implemented | Integrated for supported fields |
| Categories | `GET /categories` returns `{ categories: [{ id, name }] }`; `GET /categories/:categoryId` returns one active category. | Implemented | Category listing is integrated; the single-category lookup is not needed by current UI |
| Poster jobs | `POST /jobs` creates/publishes one-time or recurring job. Required body includes `title`, `categoryId`, `description`, `requiredEmployees`, `{ latitude, longitude }` `location`, exact `address`, and `jobType`. One-time uses offset-aware `startAt`/`endAt`; recurring uses `recurrence` (`frequency`, interval, dates, local times, timezone, weekly weekdays). Response is `{ jobId, status }`. | Implemented | Integrated |
| Poster jobs | `GET /jobs/my-posted?page&limit`; `GET /jobs/:jobId`; `GET /jobs/:jobId/details`; `PATCH /jobs/:jobId` (title, description, address, areaName, status); `POST /jobs/:jobId/cancel`. | Implemented | List, owner details, update, and cancel are integrated; the generic `GET /jobs/:jobId` wrapper is not used |
| Poster history | `GET /jobs/:jobId/history?page&limit` returns job events. `GET /jobs/:jobId/details` includes accepted employee contact details for the owner, aggregated for the job. | Implemented | Integrated; contacts are shown only in owner view |
| Occurrences | `GET /jobs/:jobId/occurrences` returns per-occurrence dates, status, required employees and available positions. `GET /jobs/:jobId/occurrences/:occurrenceId` returns public occurrence data, with private address only for the owner/assigned Employee. | Implemented | Integrated with per-occurrence separation |
| Employee discovery | `GET /jobs/available?radiusKm&categoryId&date&page&limit`; supported radii are 5/10/20/30 km. Returns public jobs, approximate area, distance, occurrence timing, available positions, page/limit/hasMore. | Implemented | Integrated without private address/contact data in discovery |
| Employee assignments | `GET /jobs/my-accepted?page&limit`, `GET /jobs/my-accepted/:assignmentId`; `POST /jobs/:jobId/occurrences/:occurrenceId/accept`; `POST .../withdraw` with optional `{ reason }`. Assignment detail includes backend `withdrawal.eligible`; backend enforces the 24-hour limit. | Implemented | Assignment list, occurrence details, accept, and withdraw are integrated; assignment-ID detail endpoint is not used |
| Completion | `GET /jobs/:jobId/occurrences/:occurrenceId/completion-status`; `POST .../confirm-completion`. Server enforces participant authorization and confirmation state. | Implemented | Integrated |
| Notifications | `GET /notifications?page&limit&unreadOnly`; `GET /notifications/unread-count`; `PATCH /notifications/:notificationId/read`; `PATCH /notifications/read-all`. | Implemented | Integrated as an in-app inbox |
| Device tokens | Authenticated `POST /devices/register`, `GET /devices`, `DELETE /devices/:deviceId`. | Implemented | Not integrated; web inbox does not claim browser push |

## Gaps and constraints identified

- There is no profile API to update an Employee's coordinates or `categorySlugs`. Registration is the only inspected write path for those values. The UI can display the current values but cannot offer a working edit/save flow without a backend endpoint.
- There is no standalone applicant/assignment list per occurrence. Owner job details include accepted employee contacts aggregated at job level; the frontend must not present them as occurrence-specific assignments.
- The refresh token is returned in JSON and is not supported as an HTTP-only cookie. The safest compatible browser approach is in-memory access/refresh tokens, which means a page reload requires signing in again. Do not use `localStorage` or `sessionStorage`.
- There is no verified browser-push setup or map/geocoding API contract. The frontend will use the in-app inbox and direct coordinate/address entry without third-party credentials or fabricated push/map functionality.
- Backend authorization remains authoritative. UI role guards and hidden controls are usability measures, not security boundaries.

## Status key

- **Implemented** means the backend route exists and its request/response behavior was inspected.
- **Integrated** means the React application has a corresponding UI/API call; it does not imply that the endpoint has been called successfully against a deployed or production system.
