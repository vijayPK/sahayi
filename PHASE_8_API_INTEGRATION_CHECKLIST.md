# Phase 8 Angular Admin API Integration Checklist

This checklist is based on the inspected Express routes, authentication middleware,
roles, migrations, and completion reports. It records supported integrations and
the backend dependencies required before a production administrator portal can
manage platform operations.

No fake admin endpoints or mock production data are used.

## Authentication and session

| Endpoint | Method | Purpose | Authorization | Feature | Status |
|---|---|---|---|---|---|
| `/auth/login` | POST | Sign in an existing account | Public, rate-limited | Admin login | Integrated only after admin provisioning and role enforcement are available |
| `/users/me` | GET | Read current profile and roles | Bearer access token | Current administrator profile | Supported by existing API |
| `/auth/refresh` | POST | Rotate access and refresh tokens | Refresh token | Session refresh | Supported by existing API |
| `/auth/logout` | POST | Revoke the current session | Bearer access token | Logout | Supported by existing API |
| `/auth/logout-all` | POST | Revoke all sessions | Bearer access token | Logout all | Supported by existing API |
| `/auth/switch-role` | POST | Switch among assigned poster/employee roles | Bearer access token | Not for admin | Backend rejects `ADMINISTRATOR`; no admin switch endpoint exists |
| `/auth/register` | POST | Public account registration | Public | Not used by admin portal | Public registration deliberately rejects administrator assignment |

The backend authentication middleware requires an active, email-verified account,
a matching token version, and a bearer access token. It also reloads database
roles on each request.

## Category visibility

| Endpoint | Method | Purpose | Authorization | Feature | Status |
|---|---|---|---|---|---|
| `/categories` | GET | List active categories | Public | Category list | Supported read-only |
| `/categories/:categoryId` | GET | Read one category | Public | Category detail | Supported read-only |

The portal must not present create, edit, activate, or deactivate category actions
because no category mutation endpoint exists.

## Available shared job and notification endpoints

| Endpoint | Method | Purpose | Authorization | Feature | Status |
|---|---|---|---|---|---|
| `/jobs/:jobId/details` | GET | Read authorized job details | Bearer access token | No general admin workflow | Not an administrative endpoint |
| `/jobs/:jobId/occurrences` | GET | Read occurrences | Bearer access token | No general admin workflow | Restricted to poster/participant context |
| `/jobs/:jobId/occurrences/:occurrenceId` | GET | Read occurrence details | Bearer access token | No general admin workflow | Restricted to poster/participant context |
| `/notifications` | GET | Read current user's notifications | Bearer access token | Not used for admin monitoring | Personal inbox only |
| `/notifications/unread-count` | GET | Read current user's unread count | Bearer access token | Not used for admin monitoring | Personal inbox only |
| `/devices` | GET | List current user's push devices | Bearer access token | Not used for admin monitoring | Personal device data only |

No existing route accepts the `administrator` role for a general job or user
administration workflow. The existing job routes enforce `job_poster`, `employee`,
or poster/employee participation. A successful login alone does not grant backend
administrative authorization.

## Missing backend capabilities

The following administrative capabilities are required, but absent from the
inspected Express API:

- Authorized administrator provisioning and removal.
- Administrator-only login/authorization route or consistent `requireRoles('administrator')` protection.
- Current administrator profile/portal session endpoint beyond the shared `/users/me` endpoint.
- Admin user listing, search, filtering, detail, activation/suspension, role, and history APIs.
- Job Poster and Employee admin listing/detail APIs.
- Dashboard metrics and recent operational activity APIs.
- Category create, update, activate/deactivate, usage, and duplicate-safe validation APIs.
- Cross-platform job listing/detail/search/filter APIs for administrators.
- Administrative job cancellation/intervention with audit logging.
- Administrative occurrence visibility independent of poster/employee ownership.
- Assignment/reassignment/withdrawal/completion moderation APIs.
- Administrative notification and push-delivery visibility.
- Worker error and retry visibility APIs.
- Reliable report/analytics APIs with date filters.
- Safe export or report endpoints.
- Audit-log listing and actor attribution APIs.
- Account-status fields and administrative status transitions.

Do not call poster/employee routes from the Angular portal and label them as
administrative functionality. Do not use direct PostgreSQL/Supabase access.

## Phase 8 implementation boundary

The Angular application may implement:

- Administrator login validation and protected routing.
- Session storage in memory plus a platform-appropriate refresh strategy.
- Current profile and role display.
- Explicit rejection of non-administrator accounts.
- Read-only category browsing.
- Clear backend-dependency screens for unavailable admin operations.
- Loading, error, empty, unauthorized, forbidden, and session-expired states.

The portal must not include:

- Public administrator registration.
- Fake dashboard totals or charts.
- Mock user/job/category records in production workflows.
- Self-assigned administrator privileges.
- Direct category mutation or account moderation without backend APIs.
- Frontend-only cancellation, reassignment, or suspension.
- Raw device tokens, verification tokens, refresh tokens, or token hashes.
