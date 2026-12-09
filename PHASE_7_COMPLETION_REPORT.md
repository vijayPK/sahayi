# Phase 7 Completion Report — Flutter Android App

## Delivered

- Added an Android-only Flutter application under `mobile/`, using Flutter 3.50.2, Dart 3.14.2, Riverpod, Dio, and platform-backed secure storage.
- Implemented registration, email verification, login, refresh, logout, role switching, password reset/change, supported profile edits, and read-only display of employee coordinates/categories.
- Implemented poster job creation and management, employee discovery and assignments, acceptance/withdrawal, completion confirmation, notification inbox, and optional Firebase push registration.
- Added API contract notes to [PHASE_7_API_INTEGRATION_CHECKLIST.md](./PHASE_7_API_INTEGRATION_CHECKLIST.md), Flutter setup and configuration guidance to [README.md](./README.md), and focused tests for login form validation and concurrent token refresh.
- Added Android internet and notification permissions, debug-only cleartext access for the local emulator API URL, Android SDK 37 compilation, and core library desugaring required by the notification plugin.

## API and security boundaries

- The app communicates only with the Express API at `/api/v1`; the default emulator URL is configurable with `API_BASE_URL`.
- Access and refresh tokens are stored using `flutter_secure_storage`; refresh requests are coalesced and rotated tokens are persisted.
- Exact addresses and contacts are displayed only when present in an authorized API response. Discovery does not request or expose precise location data.
- Firebase push is optional and requires local build-time Firebase client options. No Firebase service-account file, production credentials, or live Firebase configuration was added.
- Backend business logic, database migrations/schemas, deployment configuration, and production resources were not changed. No commit or push was made.

## Important release-readiness reminder

Phases 2–5 still have an outstanding database-validation requirement: the PostgreSQL/PostGIS integration tests and migrations have not been verified against a disposable staging database. Migration 005 and the notification-worker SQL have not been executed against PostgreSQL, and the job/concurrency, notification-outbox, and occurrence-generation integration checks remain pending.

Do not approve or execute a production migration, deployment, or Firebase release until:

1. Migrations 001–005 are applied to a disposable staging/loopback PostgreSQL database with PostGIS enabled.
2. PostgreSQL/PostGIS integration tests and the notification worker SQL are reviewed and pass.
3. The database migration and worker behavior are explicitly approved for the target environment.

This limitation is inherited from earlier phases and is not resolved by the Phase 7 Flutter build or test results.

## Validation

| Check | Result |
|---|---|
| `dart format lib test` | Passed |
| `flutter analyze` | Passed — no issues found |
| `flutter test` | Passed — API refresh single-flight and sign-in validation tests |
| `flutter build apk --debug --target lib/main.dart` | Passed — APK generated at `mobile/build/app/outputs/flutter-apk/app-debug.apk` |
| Emulator/device runtime test | Not run — no configured Android emulator/AVD |

The Android build required SDK 37 and core library desugaring for the selected notification plugin. The Windows build required an explicit forward-slash `--target lib/main.dart` to avoid a malformed default target path; the command and rationale are documented in the root README.

## Remaining limitations

- No live production API or Firebase integration test was performed.
- Firebase Android client configuration must be supplied locally to enable push. Device-token registration may be rejected until backend device-token encryption is configured; the app surfaces the failure while keeping the in-app inbox available.
- The API does not provide profile editing for employee coordinates/categories. These fields are displayed read-only. Location entry uses coordinates directly; no maps or geocoding are configured.
- The app does not include device-list management or standalone category/occurrence detail endpoints beyond the flows supported by the current API.
- Release signing and production API/Firebase values must be configured by the operator outside source control.

## Worktree preservation

The implementation was performed on `feature/production-readiness`. Pre-existing uncommitted Phase 1–6 work was preserved. No production service, database, external hosting resource, or GitHub remote was modified.
