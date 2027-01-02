# Architecture

This document is the map of the repository: how the workspaces relate, how code and configuration
flow through them, and how the local and production topologies are assembled.

**Scope.** One deployment holds one organisation's data: the schema is single-tenant, with no
legal-entity boundary and no `tenant_id`. Payroll and statutory filing are out of scope by design.
See [what Peoplevate is not](../README.md#what-peoplevate-is-not).

## Repository layout

```
apps/
  api/        @peoplevate/api      Express 5 + Prisma 7 REST API (ESM, Node 24)
  web/        @peoplevate/web      React 19 + Vite 8 SPA
  e2e/        @peoplevate/e2e      Playwright suite + orchestration against real servers
packages/
  contracts/  @peoplevate/contracts  runtime-agnostic wire values, labels, API primitives
  eslint-config/  shared flat config + dependency-boundary policy
  vitest-config/  shared Vitest base options
  tsconfig/       shared base.json / react.json
docs/         operator, API and architecture documentation (+ adr/)
```

`apps/*` are deployable (or runnable) artifacts. `packages/*` are internal libraries and tooling.
The e2e app is not shipped to production; it drives the real web and API processes.

## Dependency rule

```
apps/*  ->  packages/*        (allowed)
packages/*  ->  apps/*        (forbidden)
packages/*  ->  packages/*    (allowed for tooling/config packages)
```

`@peoplevate/eslint-config` enforces it: it configures `eslint-plugin-boundaries` with the
`app`/`contracts`/`tooling` elements and a `default: disallow` policy plus explicit policies
(`app -> {app, contracts, tooling}`, `contracts -> contracts`, `tooling -> tooling`). A
`packages/*` import of `apps/*` fails `pnpm lint`.

Apps may depend on other apps only through the contracts package, never by importing each other's
source.

## Build order

The shared packages are compiled, not consumed as source:

1. `packages/contracts` is built to `dist/` (`tsc -p tsconfig.build.json`).
2. The API generates its Prisma client into `apps/api/generated` (`pnpm db:generate`).
3. `apps/api` and `apps/web` typecheck/build against those outputs.

Every entry point preserves that order: `pnpm dev`/`build`/`typecheck`, the CI setup action, and
both Dockerfiles (`contracts build` before `prisma generate` and before the app build). The
generated Prisma client is gitignored and always rebuilt; `#prisma` maps to it in the API package,
Vitest and Docker.

## Configuration flow

There is exactly one committed template, the repository-root `.env.example`. Copy it once:

```bash
cp .env.example .env
```

| Consumer               | How it reads `.env`                                                      |
| ---------------------- | ------------------------------------------------------------------------ |
| API process / scripts  | `apps/api/src/config/load-env.ts` (resolved from `import.meta.url`)      |
| Prisma CLI and seed    | the same module, imported by `prisma.config.ts` and `prisma/load-env.ts` |
| Web build / dev server | Vite `envDir` at the repo root + `loadEnv(mode, envDir, 'VITE_')`        |
| Unit tests             | API setup imports `load-env.ts`; the web config reuses Vite `envDir`     |
| Integration tests      | `global-setup` resolves the URL, then publishes it to the workers        |
| E2E harness            | `run-e2e.mjs` loads the root file and overrides per-process values       |
| Docker Compose         | `env_file: .env` plus explicit container overrides for hosts/paths       |

Precedence is always **real process environment > `.env` file > built-in defaults**. That lets CI,
the E2E script and Compose override individual values without editing the file.

Database routing in tests:

- `NODE_ENV=test` maps `TEST_DATABASE_URL` onto `DATABASE_URL` when no explicit URL was set before
  the file was loaded.
- Integration setup resolves `INTEGRATION_DATABASE_URL` -> `TEST_DATABASE_URL` -> `DATABASE_URL`
  and refuses to run against a database literally named `peoplevate` (the development database),
  because the suite migrates and truncates data.
- Test setups force test-only Argon2 costs, password policy and rate limits so a
  production-shaped `.env` cannot make the suites slow or flaky.

## Sessions and single sign-on

Sessions are issued by the API and stored server-side in `RefreshToken` rows: access tokens are
short-lived Bearer JWTs, while the refresh token lives only in an `httpOnly`, `SameSite=Strict`
cookie scoped to `/api/auth` and rotates on every refresh with reuse detection. Optional OIDC
single sign-on (Keycloak) reuses the same session machinery: `/api/auth/oidc/start` redirects to
the provider with state, nonce and PKCE S256 material in an encrypted `httpOnly` transaction
cookie; `/api/auth/oidc/callback` verifies the ID token and either binds an existing account by
verified email or matches an existing `(issuer, subject)` pair, then establishes a normal local
session. OIDC refresh-token rows carry `auth_method = OIDC` and an encrypted provider refresh
token, which is redeemed on each local refresh so provider-side disablement ends the session.
Accounts are never auto-created, and optional group-to-role mapping keeps the local role when no
mapped group matches.

## Topologies

### Host development (Dockerized database)

```mermaid
flowchart LR
  browser -->|":5173"| vite[Vite dev server]
  vite -->|"/api proxy"| api[API :4000]
  api --> db[(peoplevate-db container<br/>PostgreSQL :5432)]
  api -. SMTP .-> smtp[(configured SMTP server)]
```

`pnpm dev` starts the PostgreSQL container (`pnpm db:up`), generates the Prisma client and applies
pending migrations (`pnpm db:prepare`), runs `contracts:build` once, and then both dev servers on the
host. The API reaches the database through `DATABASE_URL` at `localhost:5432`, so no local PostgreSQL
installation is required. Browser API calls use the Vite proxy, so the SPA needs no CORS exception in
development.

### Docker development (`docker-compose.dev.yml`)

```mermaid
flowchart LR
  browser -->|":5173"| web[Vite dev container<br/>bind mount + polling]
  web -->|"/api -> backend:4000"| api[API dev container<br/>tsx watch, bind mount]
  api --> db[(postgres container)]
  api -->|"SMTP mailpit:1025"| mailpit[Mailpit<br/>UI :8025]
```

The repository is bind-mounted at `/workspace`; anonymous volumes keep the container's
`node_modules` and the generated Prisma client. Dev uploads/logs use `peoplevate-dev-*` volumes so
the root-run dev container never changes the ownership of production volumes. Migrations and seed
run through one-shot services under the `tools` profile (`pnpm docker:migrate` / `pnpm docker:seed`).

### Production Compose

```mermaid
flowchart LR
  browser -->|":${APP_PORT}"| nginx[nginx-unprivileged<br/>UID 101, :8080]
  nginx -->|"/api, /health"| api[API :4000<br/>UID app]
  api --> db[(postgres:18)]
  api --> uploads[(uploads volume)]
  api --> logs[(logs volume)]
```

Only the frontend publishes a public port. Nginx serves the built SPA and proxies `/api` and
`/health`; the database and API ports bind to `127.0.0.1`. Migrations run in the one-shot `migrate`
service before the backend starts, and both application images run non-root. Container logs are
capped (`10m` x 3 files).

The same topology is available from prebuilt images: the Release workflow publishes `backend`,
`frontend` and `migrate` to GHCR, and `docker-compose.images.yml` runs them with identical service
names, volumes and environment wiring (see [deployment](./deployment.md#11-published-container-images)).

## State and artifacts

| Path                          | Kind                   | Notes                                                |
| ----------------------------- | ---------------------- | ---------------------------------------------------- |
| `apps/api/generated`          | generated (gitignored) | Prisma client; regenerated on install/build/start    |
| `apps/web/dist`               | build output           | Vite bundles served by Nginx or uploaded to Pages    |
| `apps/api/uploads`            | runtime data           | Uploaded documents (volume in Compose)               |
| `apps/api/logs`               | runtime data           | `email.log` and future file logs (volume in Compose) |
| `peoplevate-db-data`          | volume                 | PostgreSQL data (host dev and Compose share it)      |
| `peoplevate-dev-uploads/logs` | volumes (dev only)     | Kept separate from production ownership              |

## CI and release

| Workflow / job            | What it proves                                                        |
| ------------------------- | --------------------------------------------------------------------- |
| `ci` -> validate          | Per-app typecheck (app + tests), lint, CSS lint, production build     |
| `ci` -> test              | Unit tests with coverage, uploaded to Codecov per flag                |
| `ci` -> integration       | Real HTTP + service + database stack against PostgreSQL               |
| `ci` -> e2e               | Real browser against real servers + seeded database                   |
| `ci` -> docker            | All Compose files validate; production images build (no push)         |
| `release`                 | Publishes `backend`/`frontend` images to GHCR and creates the Release |
| `release-prepare/publish` | Version bump, changelog, release PR, tag after merge                  |
| `deploy-pages`            | Mock-mode SPA build of `apps/web/dist` deployed to Cloudflare Pages   |

The `changes` job filters expensive jobs by path (API, web, Docker), while validate/test always run
so the check names remain stable for branch protection.

## Decisions

- [ADR 0001 — apps/packages monorepo layout](./adr/0001-monorepo-layout.md)
- [ADR 0002 — shared contracts and TypeScript config](./adr/0002-shared-contracts-and-tsconfig.md)
- [ADR 0003 — single root environment file](./adr/0003-single-root-env.md)
- [ADR 0004 — Docker dev overlay and production hardening](./adr/0004-docker-dev-and-hardening.md)
- [ADR 0005 — package names decoupled from image names](./adr/0005-package-and-image-names.md)
- [ADR 0006 — release versioning tiers](./adr/0006-versioning-tiers.md)
- [ADR 0007 — Docker artifacts colocated with their apps](./adr/0007-docker-artifacts-colocated.md)
- [ADR 0008 — deferred orchestration and database package](./adr/0008-deferred-orchestration-and-database.md)
- [ADR 0009 — Dockerized development database](./adr/0009-dockerized-development-database.md)
