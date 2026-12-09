# Sahayi Web

Responsive React and TypeScript frontend for the Sahayi job-posting and employee-acceptance API.

## Requirements

- Node.js 20.19 or newer
- The Sahayi Express API running locally or deployed to a trusted HTTPS origin

## Setup

1. Install frontend dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and set `VITE_API_BASE_URL` to the API's `/api/v1` URL.
3. Start the development server with `npm run dev`.

The default API URL is `http://localhost:10000/api/v1`. Vite environment variables are public browser configuration; never put credentials or secret keys in `VITE_*` variables.

## Validation and build

- `npm test` runs the focused API-client tests.
- `npm run lint` checks the TypeScript and React source.
- `npm run typecheck` runs the TypeScript project checks.
- `npm run build` type-checks and creates the production bundle in `dist/`.

## Session and API constraints

Access and refresh tokens are held in memory only. Reloading the page clears the session and requires the user to sign in again; tokens are not stored in `localStorage`, `sessionStorage`, or browser cookies. Deploy the frontend only over HTTPS and configure the backend CORS allowlist for its exact origin.

Registration and job workflows use the existing Express API. Employee profile editing currently cannot change saved coordinates or categories because the API does not expose those update operations. Location entry uses coordinates; no map/geocoding integration is configured. Notifications are shown in the in-app inbox; browser push is not configured.
