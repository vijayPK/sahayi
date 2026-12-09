# Sahayi Angular Admin Portal

This is the protected administrator client for the Sahayi Express API.

## Requirements

- Node.js 20 or newer
- npm
- Angular CLI 22.3.0
- TypeScript 6.0.2
- A running non-production Sahayi API for authenticated checks

## Install and run

```powershell
cd admin
npm install
npm start
```

The development API base URL is configured in
`src/environments/environment.development.ts`:

```ts
apiBaseUrl: 'http://localhost:10000/api/v1'
```

Production builds use `src/environments/environment.ts`. Configure its
same-origin API path for the intended deployment without adding secrets.

## Commands

```powershell
npm test
npm run lint
npm run typecheck
npm run build
```

## Security and API boundaries

- The portal contains no public administrator registration.
- Login requires an existing account whose `/users/me` response includes
  `ADMINISTRATOR`.
- Access and refresh tokens remain in memory. They are not written to
  `localStorage`, `sessionStorage`, cookies, logs, or source control.
- Reloading the browser requires a new login.
- Angular route guards improve navigation only. Every backend operation must
  enforce administrator authorization independently.
- The portal does not access PostgreSQL or Supabase directly.
- No mock dashboard metrics or fake user/job moderation actions are used.

## Implemented

- Protected administrator login and role validation.
- Access-token interceptor and refresh-token rotation.
- Session-expired handling and logout.
- Administrator shell navigation.
- Read-only category listing.
- Backend-health and category-count dashboard cards.
- Explicit documentation for missing administrative backend APIs.

## Missing backend dependencies

The current Express API provides shared authentication, profile, category-read,
job, notification, and device endpoints. It does not expose administrator
provisioning or administrator-only user, category-mutation, job, occurrence,
dashboard, report, audit, or worker-monitoring APIs. Those operations are not
presented as functional in this portal.
