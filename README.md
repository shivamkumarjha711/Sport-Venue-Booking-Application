# PlaySlot

PlaySlot is a sports venue reservation app. Customers can search a MySQL-backed catalog, find slots by date, reserve a time, review their booking history, and cancel eligible reservations. The administrator workspace manages venues, operating hours, slots and users and shows booking trends and confirmed booking value.

React, Vite, TypeScript and Tailwind power the frontend. React Router, Redux Toolkit, TanStack Query, Axios, React Hook Form, Zod and Lucide handle navigation, state, API calls and forms. The API uses Express, Prisma, MySQL 8, Argon2id, JWT, Pino and Swagger.

![PlaySlot desktop home](docs/screenshots/home.png)

[Mobile preview](docs/screenshots/mobile.png) · [Administrator dashboard](docs/screenshots/admin.png)

## Run with Docker Compose

1. Install Docker with Compose v2.
2. Copy `.env.example` to `.env`. Set unique values for `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD`, and `JWT_SECRET`. Use URL-safe MySQL passwords when Compose derives connection URLs. Generate a signing secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
3. Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`. For demo venues and customers, set `SEED_DEMO=true` and a separate `SEED_USER_PASSWORD`. Seed passwords must have at least 12 characters.
4. Start the services and seed the database.

```bash
docker compose up --build -d
docker compose ps
docker compose run --rm --no-deps migrate npm run db:seed
```

Open [PlaySlot](http://localhost:5173/), [Swagger](http://localhost:5173/api/v1/docs/) or [API readiness](http://localhost:5173/api/v1/ready). The initial admin uses the configured email and password. Demo customers are `maya@example.test` and `arjun@example.test` with the configured demo password. Start fresh demo environments to repopulate the 14-day slot fixture. Compose applies migrations before starting the API. Run `docker compose logs -f backend` for API logs and `docker compose down` to stop services while preserving the MySQL volume.

## Run without Docker

Use Node 22 LTS (22.20 or later) and MySQL 8. Create the `playslot` schema and its user, then set `DATABASE_URL`, `JWT_SECRET` and demo settings in `.env`. The application binds the Vite server to loopback and uses its same-origin API proxy. Use [the local development URL](http://127.0.0.1:5173/) and the matching `APP_ORIGIN`.

```bash
npm ci
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Prisma MySQL connection for native development |
| `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD` | Compose MySQL initialization |
| `MIGRATION_DATABASE_URL`, `COMPOSE_DATABASE_URL` | Optional separate deploy and runtime database credentials |
| `JWT_SECRET` | Random access-token signing secret, at least 32 characters |
| `APP_ORIGIN` | Comma-delimited allowlist for browser and cookie requests |
| `PORT`, `WEB_PORT` | API port for native development and loopback web port for Compose |
| `CANCELLATION_MINUTES`, `REFRESH_DAYS` | Customer cancellation window and refresh family lifetime |
| `COOKIE_SECURE`, `ALLOW_INSECURE_LOCAL` | HTTPS cookie policy and loopback-only HTTP mode |
| `TRUST_PROXY`, `COMPOSE_TRUST_PROXY` | Trusted proxy hop counts for native and Compose installs |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Initial administrator credentials |
| `SEED_DEMO`, `SEED_USER_PASSWORD` | Optional demo fixture and customer password |
| `TEST_DATABASE_URL` | Separate MySQL test database with a name ending in `_test` |

## Verify

Use a dedicated MySQL database and user for tests. Put `TEST_DATABASE_URL` in the shell environment or in an ignored `.env.test` file. Enable `SEED_DEMO=true` for browser tests and use the test administrator and customer seed settings. Browser tests use their own frontend and API ports.

```bash
npm run db:test -- --seed
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

- `backend/src/` contains the Express application, session middleware and business services. `backend/prisma/` contains the schema, migration history and seed.
- `frontend/src/` contains routes and customer and administrator screens. `frontend/public/images/` contains generated demo venue photography.
- `backend/tests/`, `frontend/tests/` and `e2e/` contain API integration tests, React tests and Playwright journeys.
- `deploy/` and `.github/workflows/` contain deployment and automation configuration.

See [architecture, ER diagram and permission matrix](docs/architecture.md), [deployment](docs/deployment.md) and [verification results](docs/verification.md).
