# Phase 9 Issue Tracker

**Overall status: BLOCKED by P9-001 (disposable PostgreSQL/PostGIS) and P9-002
(missing administrator backend APIs).** No database or live end-to-end result is
reported as passed unless it has executable evidence.

No security or integration issue is considered resolved until it has a retest result.

| Issue ID | Affected component | Description | Impact | Recommended fix | Status | Retest |
|---|---|---|---|---|---|---|
| P9-001 | Database | Disposable PostgreSQL/PostGIS validation is missing | Critical release gate: migrations, RLS, concurrency and spatial behavior are unverified | Provision a dedicated loopback-only PostgreSQL/PostGIS database and execute migrations 001–005 plus opt-in integration tests | BLOCKED | WSL PostgreSQL 14/PostGIS installed; database creation hangs in the WSL filesystem, and Docker Desktop/engine cannot provide the database |
| P9-002 | Express/Angular Admin | Dedicated administrator role provisioning and APIs are missing | High: administrative workflows cannot be enabled securely | Add separate approved administrator provisioning and explicit backend `administrator` authorization | UNRESOLVED PRODUCT DEPENDENCY | Backend and Angular static/role checks passed; live admin authorization blocked |
| P9-003 | Git credentials | Previously disclosed credentials require manual provider rotation | High until rotated | Rotate provider/database/email/Firebase/JWT secrets outside source control | UNRESOLVED MANUAL ACTION | Not claimable here |
| P9-004 | Docker/WSL | Docker Desktop engine and WSL database creation are unavailable for a clean disposable database | Medium validation blocker | Repair the container/WSL environment or provide a separate local PostgreSQL/PostGIS instance | BLOCKED | Docker engine API failed; WSL PG/PostGIS installed but database creation timed out/hung |
| P9-005 | Backend test runner | Root `npm test` also scanned React TypeScript tests outside the backend suite | Medium validation defect | Restrict `npm test` to `test/*.test.js` | FIXED | Retest passed: 61 passed, 0 failed, 3 database integration tests skipped |
| P9-006 | React test runner | Vitest memory-storage test could not access jsdom storage under the current Node/Vitest environment | Medium test defect | Add explicit memory `Storage` implementations to the test fixture | FIXED | Retest passed: 2 test files, 4 tests |
| P9-007 | Root npm dependencies | Eight moderate Firebase-admin dependency findings remain | Medium supply-chain finding | Review `firebase-admin` 14-compatible upgrade and patched transitive dependencies; no blind major upgrade | OPEN | `npm audit --omit=dev` reported 8 moderate, 0 high, 0 critical |
| P9-008 | React/Angular dependencies | React and Angular production dependency audits reported no vulnerabilities | Informational | Keep lockfiles current and rerun audits | PASSED | 0 vulnerabilities in both production audits |
| P9-009 | Secrets | Current worktree and Git history patterns found no matching credentials | Informational with manual rotation reminder | Preserve rotation actions and continue secret scanning in CI | PASSED | No value was printed; historical credentials from prior chat remain manual rotation work |
