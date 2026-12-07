# Peoplevate

### Auditable HR. HR with proof.

**Recruit · Onboard · Track time · Review · Offboard** — one continuous employee record,
with encrypted PII, four-tier RBAC and an audit trail for every change and every sensitive
read, download or export, on your own infrastructure.

Most HR software asks you to trust the vendor's controls. Open-source HR leaves you to build the
evidence yourself. Peoplevate inverts that: it runs on your infrastructure, encrypts PII and
documents under your keys, and records who accessed, changed, exported or erased employee data —
so answers to a DPO, works council or auditor come from your own system, not someone else's
report.

[![License](https://img.shields.io/github/license/orbivort/peoplevate?style=flat-square)](./LICENSE)
[![Release](https://img.shields.io/github/v/release/orbivort/peoplevate?include_prereleases&sort=semver&style=flat-square)](https://github.com/orbivort/peoplevate/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/orbivort/peoplevate/ci.yml?branch=main&label=CI&logo=github&style=flat-square)](https://github.com/orbivort/peoplevate/actions/workflows/ci.yml)
[![codecov](https://codecov.io/github/orbivort/peoplevate/graph/badge.svg)](https://codecov.io/github/orbivort/peoplevate)

## About

Peoplevate is an **auditable HR system of record**: one record per employee across job
requisition and offer, onboarding, attendance, timesheets and leave, performance reviews, and
offboarding with final settlement. What distinguishes it is not the module list but what it can
show about its own operation — AES-256-GCM encryption of PII, salary and uploaded documents; JWT
sessions with rotating refresh tokens; RBAC enforced on API and UI; and audit logging for every
mutation and every sensitive read, download or export, including retention purges.

It is built on a layered `routes → services → Prisma` backend in strict-mode TypeScript, and
designed to be operated by the organisation that owns the data: a single Docker Compose stack,
employee records and documents that never leave your infrastructure, and Apache-2.0 licensing so
the code stays available to you. It is deliberately not a payroll engine or a cloud service —
payroll and statutory filing stay with your accountant or ERP.

## Features

- **Recruitment → hire** — requisition approval workflow (draft → pending → approved → published →
  closed), postings, candidate pipeline (APPLIED → SCREENING → INTERVIEW → OFFER → HIRED),
  interview scheduling and offer letters.
- **Onboarding** — tasks for document submission, equipment, orientation and system access.
- **Attendance, timesheets & leave** — clock in/out with IP capture and grace minutes; project and
  task catalog; weekly (Mon–Sun) timesheets with a 24-hour daily cap, manager approval and email
  notifications; leave types, policy groups, entitlements and balances with manager → HR approval;
  holiday calendars.
- **Performance** — evaluation cycles (probation / mid-year / end-year) with self → manager → HR
  review and optional rebuttals.
- **Offboarding** — clearance checklists, exit interviews and settlements, driven by a state
  machine (INITIATED → CLEARANCE_IN_PROGRESS → EXIT_INTERVIEW → SETTLEMENT → CLOSED).
- **Organization** — hierarchical departments, positions and employees with manager relationships,
  plus employment-change tracking with before/after history.
- **Documents** — typed documents (contract, national ID, passport, …) with encrypted PII, expiry
  tracking and automated expiry alerts.
- **Security & compliance** — four-tier RBAC (ADMIN / HR_MANAGER / MANAGER / EMPLOYEE), account
  lockout, rate limiting, GDPR data-subject rights, retention policies and breach notification.
- **Automation** — scheduled jobs for document expiry, leave accrual, probation, deactivation,
  retention purge and DSAR SLA checks.

## Prerequisites

- **Docker Engine 24+** with Docker Compose v2 (database container, and the full stack)
- **Node.js** `^24` and **pnpm** `^11` (pinned as `pnpm@11.21.0`) for local development

A local PostgreSQL is not required — development uses the `peoplevate-db` container.

## Quick Start (Docker)

```bash
# 1. Configure environment
cp .env.example .env     # set POSTGRES_PASSWORD, JWT_SECRET, FIELD_ENCRYPTION_KEY

# 2. Build and start the database, migration job, backend and frontend
docker compose up -d --build

# 3. Verify all services report "healthy" (the one-shot `migrate` service exits 0)
docker compose ps
```

Open the app at <http://localhost>; the API is proxied at `/api` (health at `/health`). Data lives
in named volumes and survives `docker compose down`; the one-shot `migrate` service applies schema
migrations before the backend starts. See
[`docs/deployment.md`](./docs/deployment.md) for the operational guide.

Three container layouts share the same services and volumes; only the image source differs:

| Use case                                  | Compose file                                    | Script                                                  |
| ----------------------------------------- | ----------------------------------------------- | ------------------------------------------------------- |
| Production stack built from this checkout | `docker-compose.yml`                            | `pnpm docker:prod`, or `docker compose up -d --build`   |
| Signed images published by each release   | `docker-compose.images.yml`                     | `pnpm docker:images:pull`, then `pnpm docker:images:up` |
| Hot-reload development loop               | `docker-compose.yml` + `docker-compose.dev.yml` | `pnpm docker:dev`                                       |

For a containerised development loop (bind-mounted, hot reload, Mailpit instead of sending email):

```bash
pnpm docker:dev        # db, backend, web and mailpit (web :5173, API :4000, Mailpit :8025)
pnpm docker:seed       # apply migrations and seed demo data
pnpm docker:dev:down   # stop the stack (volumes kept)
```

## Getting Started (local development)

```bash
pnpm install
cp .env.example .env   # required: DATABASE_URL, JWT_SECRET, FIELD_ENCRYPTION_KEY
pnpm db:up             # start the PostgreSQL container
pnpm db:prepare        # generate the Prisma client and apply migrations
pnpm db:seed           # optional sample data
pnpm dev               # backend :4000, frontend :5173
```

Open the frontend at <http://localhost:5173>. `pnpm dev:api` / `pnpm dev:web` run each app
individually. If a database was created with `pnpm db:push` (no migration history), `db:prepare`
fails with P3005 — recreate it with `pnpm db:reset` or baseline the migration.

## Common Scripts

| Command                                   | Description                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------- |
| `pnpm dev`                                | Prepare the database, then run backend and frontend in watch mode               |
| `pnpm build`                              | Build contracts and the web bundle; type-check the API                          |
| `pnpm typecheck` / `pnpm lint`            | Type-check both apps / lint TS and CSS                                          |
| `pnpm format:check` / `pnpm format:write` | Check / apply Prettier formatting                                               |
| `pnpm test`                               | Frontend + backend unit tests                                                   |
| `pnpm test:integration`                   | Backend integration tests (requires `pnpm db:up`)                               |
| `pnpm test:e2e`                           | Playwright end-to-end tests (`pnpm test:e2e:install` once for browsers)         |
| `pnpm db:*` / `db:prepare`                | Prisma generate / migrate / push / seed / studio; prepare client + migrations   |
| `pnpm db:up` / `db:down` / `db:reset`     | Start / stop / recreate the development database container                      |
| `pnpm run ci`                             | Full CI pass: typecheck, test typecheck, lint, CSS lint, format check, coverage |

## Environment Variables

All apps read the repository-root `.env` (from `.env.example`); real process environment variables
override it. Required backend vars, validated by zod at startup:

- `DATABASE_URL` — PostgreSQL connection string
- `JWT_SECRET` — at least 32 characters
- `FIELD_ENCRYPTION_KEY` — at least 32 characters (AES-256 for PII/salary)

Optional:

- `TEST_DATABASE_URL` — test database (default `peoplevate_test`)
- `E2E_BASE_URL` / `E2E_API_URL` / `E2E_DB_URL` — Playwright targets
- `VITE_USE_MOCK` — set `false` to use the real API instead of mock data
- `VITE_API_BASE`, `VITE_API_PROXY_TARGET`, `VITE_DEV_PORT`, `VITE_USE_POLLING` — frontend API
  base, proxy target, dev port, and polling file watch for containers

## Architecture

`frontend (Nginx + React SPA, /api proxy)` → `backend (Express 5 + Prisma 7, Node 24)` →
`PostgreSQL 18`, with encrypted uploads, logs/audit trail and SMTP. The backend is layered as
`routes/` (HTTP + validation) → `services/` (business logic) → `config/prisma.ts`, with co-located
`*.test.ts` files. Database conventions: UUID keys, snake_case columns, `_at` timestamp suffixes and
soft deletes via `deleted_at`. See [`docs/api-overview.md`](./docs/api-overview.md) for the REST
reference.

## Security & Compliance

- PII and salary are encrypted at rest with AES-256-GCM, with versioned key management and a
  legacy decryption fallback; plaintext salaries appear as `[redacted]` in the audit log.
- 15-minute access tokens with 7-day rotating refresh tokens (hashed at rest, reuse detection);
  argon2 password hashing; account lockout after 5 failed attempts.
- RBAC enforced on frontend routes and backend middleware; Helmet, CORS allow-listing and request
  body limits applied by default.
- GDPR data-subject rights with SLA tracking, retention policies with legal hold, breach
  notification (72-hour deadline) and consent evidence.

To report a vulnerability, see [SECURITY.md](./SECURITY.md).

## Documentation

| Document                                           | Purpose                                                   |
| -------------------------------------------------- | --------------------------------------------------------- |
| [Usage Guide](./docs/usage-guide.md)               | Module behavior, role workflows and frontend routes       |
| [Roles & Permissions](./docs/roles-permissions.md) | RBAC role matrix and capability mapping                   |
| [API Overview](./docs/api-overview.md)             | REST endpoint reference                                   |
| [Architecture](./docs/architecture.md)             | Repository map, dependency rule and deployment topologies |
| [Deployment](./docs/deployment.md)                 | Production deployment with Docker Compose                 |

## Tech Stack

- **Backend** (`apps/api`) — Node 24, Express 5, TypeScript (strict, ESM), Prisma 7 with
  PostgreSQL 18; JWT, argon2, zod, helmet, nodemailer, winston, node-cron; Vitest + supertest.
- **Frontend** (`apps/web`) — React 19, TypeScript, Vite 8, Tailwind CSS v4, Radix UI,
  framer-motion, Formik, React Router 8; Vitest + Testing Library + MSW.
- **End-to-end** (`apps/e2e`) — Playwright against a real backend and seeded database.
- **Shared** — `@peoplevate/contracts` (wire contracts, labels, API primitives) plus shared ESLint,
  Vitest and TypeScript configs.

## Repository Layout

```
apps/
  api/    @peoplevate/api — Express 5 + Prisma 7 API (ESM)
  web/    @peoplevate/web — React 19 + Vite SPA
  e2e/    @peoplevate/e2e — Playwright end-to-end tests
packages/
  contracts/     @peoplevate/contracts — shared wire contracts
  eslint-config/ @peoplevate/eslint-config — shared ESLint flat config
  vitest-config/ @peoplevate/vitest-config — shared Vitest base config
  tsconfig/      @peoplevate/tsconfig — shared TypeScript configs
docs/     engineering, deployment and compliance documentation
```

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md). Run
`pnpm run ci` before opening a pull request.

## License

Apache License 2.0 (SPDX: `Apache-2.0`). See [LICENSE](./LICENSE); third-party notices are in
[THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md).
