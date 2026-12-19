# RecycleConnect

A responsive municipal recycling platform for households, collectors, recycling centers, and administrators. The React client lives in `client/`; the TypeScript/Express API and Prisma 6 SQLite database are in `server/`.

## Requirements

- Node.js 20 or newer
- npm 10 or newer

## Local development

1. Copy `.env.example` to `.env`. Set `JWT_SECRET` to a private, random value of at least 32 characters. Keep `.env` private; it is ignored by Git.
2. From the project root, install dependencies and initialize the development database:

   ```sh
   npm install
   npm run db:push
   npm run db:seed
   ```

3. Start the API and frontend together:

   ```sh
   npm run dev
   ```

   Open `http://localhost:5173` in a browser. The API listens on `http://localhost:3001`. Keep the terminal running while you use the app.

On Windows PowerShell, copy the environment file with `Copy-Item .env.example .env`. If the development seed needs to be refreshed, run `npm run db:seed` again; it upserts the demo records.

### Development demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Household | `household@recycleconnect.local` | `RecycleDemo1!` |
| Collector | `collector@recycleconnect.local` | `RecycleDemo1!` |
| Recycling center | `center@recycleconnect.local` | `RecycleDemo1!` |
| Admin | `admin@recycleconnect.local` | `RecycleDemo1!` |

These accounts and the seed command are development-only. The seed refuses to run when `NODE_ENV=production`.

## Features

- **Households:** register, save pickup addresses, select an OpenStreetMap location, check area/date slot availability, request/reschedule/cancel pickups, follow status timelines and notifications, earn and redeem points.
- **Waste guide:** searchable, seeded item preparation advice and seven waste categories. Classification is a database-backed service; no AI classification is simulated.
- **Collectors:** view only assigned pickups and transition them from assigned to on-the-way to collected.
- **Recycling centers:** manage accepted materials and verify collected weights by category.
- **Rewards:** a transaction ledger, one award per verified pickup, non-negative balance checks, reward catalog and redemption history, and a leaderboard households explicitly opt into.
- **Municipal administrators:** create and deactivate staff accounts, assign collectors and centers, set category point rates, manage rewards, view date/area-filtered reports, and download CSV.
- Pickup photos accept JPG, PNG, or WebP up to 5 MB and are served only to users authorized for that pickup.

## Pages

Landing, sign in, household registration/dashboard, new pickup, pickup details, waste guide, rewards, collector tasks, center verification, admin dashboard, profile/notifications, and not found.

## Commands

- `npm run dev` — run both applications with reload
- `npm run build` — type-check and create production builds for both workspaces
- `npm test` — reset the separate test database and run API integration tests; it does not reset `dev.db`
- `npm run db:push` — apply the Prisma schema to the development SQLite database
- `npm run db:seed` — load/update development categories, guide entries, demo accounts, center materials, and rewards

## API overview

- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET /api/pickups`, `POST /api/pickups`, `GET /api/pickups/:id`, `GET /api/pickups/availability`
- `PATCH /api/pickups/:id/reschedule`, `PATCH /api/pickups/:id/cancel`, `PATCH /api/pickups/:id/status`
- `GET /api/guide`, `GET /api/pickups/categories`
- `GET /api/center/pickups`, `POST /api/center/pickups/:id/verify`, `GET/PUT /api/center/materials`
- `GET /api/rewards`, `GET /api/rewards/ledger`, `GET /api/rewards/redemptions`, `POST /api/rewards/:id/redeem`
- `GET /api/admin/reports`, `GET /api/admin/reports.csv`, `GET /api/admin/users`
- `GET /api/profile`, `PATCH /api/profile`, `GET /api/notifications`
- `GET /api/health`

Protected API routes enforce roles and record ownership/assignment on the server. Public registration always creates a household. Login uses bcrypt password hashes, a rate limit, and a signed JWT in an HttpOnly, SameSite=Lax cookie.

## Production deployment notes

1. Set production-only environment variables: a unique `JWT_SECRET`, production `NODE_ENV`, a production database URL, and the exact HTTPS frontend origin in `CLIENT_ORIGIN`. Never use the demo credentials or commit `.env`.
2. Use a persistent database volume. SQLite is appropriate for a single-instance deployment; use PostgreSQL for multi-instance production and generate/apply reviewed Prisma migrations when changing providers.
3. Build from the repository root with `npm ci` and `npm run build`. Run the API with `npm start --workspace=server`.
4. Serve `client/dist` from an HTTPS web server and configure it to proxy `/api` to the API service. Keep the frontend and API on the same site so the HttpOnly cookie works. The development Vite proxy is not a production reverse proxy.
5. Persist `server/uploads` on durable storage, restrict access to the service, and back up the database and uploads. The development photo store is local disk.
6. Configure HTTPS termination, backups, monitoring for `/api/health`, and an appropriate OpenStreetMap tile provider/usage policy for production traffic.

The cookie's `Secure` flag is enabled in production. Review deployment-specific proxy, storage, backup, and database settings before exposing the service publicly.
