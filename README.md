# Peoplevate

### Auditable HR. HR with proof.

**One employee record from requisition to exit** — recruitment, onboarding, attendance, timesheets,
leave, performance and offboarding — with encrypted PII, four-tier RBAC and an audit trail that
records changes, downloads, exports and erasures, on your own infrastructure.

Most HR software asks you to trust the vendor's controls. Open-source HR gives you the software and
leaves you to assemble the evidence yourself. Peoplevate is built for the third option: it runs on
your servers, encrypts personal data and documents under your keys, and records who changed, downloaded,
exported or erased employee data — so the answer to a DPO, works council or auditor comes from your
own system rather than someone else's report.

It is deliberately not a payroll engine and not a cloud service. Those are boundaries, not
unfinished work.

[![License](https://img.shields.io/github/license/orbivort/peoplevate?style=flat-square)](./LICENSE)
[![Release](https://img.shields.io/github/v/release/orbivort/peoplevate?include_prereleases&sort=semver&style=flat-square)](https://github.com/orbivort/peoplevate/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/orbivort/peoplevate/ci.yml?branch=main&label=CI&logo=github&style=flat-square)](https://github.com/orbivort/peoplevate/actions/workflows/ci.yml)
[![codecov](https://codecov.io/github/orbivort/peoplevate/graph/badge.svg)](https://codecov.io/github/orbivort/peoplevate)

## Why Peoplevate exists

HR software is usually bought in one of two shapes, and both leave a gap between what an
organisation must prove and what it can actually produce.

| Option                      | What it gives you                                                    | What it leaves with someone else                                                                                                                          |
| --------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Hosted HR suites**        | Fast adoption, broad modules, payroll adjacency                      | Assurance by contract. Your auditor sees the vendor's report, not the history of your own data, and salary and identity data sit in a processor's estate. |
| **Free and self-hosted HR** | Zero licence cost, wide module coverage, control of the host         | Evidence. Field-level PII encryption, download and export auditing, and exportable proof are yours to design, build and defend.                           |
| **Peoplevate**              | An HR system of record you operate, and an audit trail you can query | Nothing about custody. Tamper evidence and identity hardening are stated as open work below.                                                              |

> For HR, operations and compliance leaders in 50–500-person organisations that must demonstrate
> how employee data is handled, **Peoplevate** is the auditable HR system of record that produces
> its own evidence — because it runs on your infrastructure, encrypts personal data and documents
> under your keys, and records every change, download, export and erasure.
>
> Unlike hosted suites, which ask you to trust their controls, and free self-hosted HR, which
> leaves you to build the evidence yourself, Peoplevate lets you hand your auditor the proof.

### How we expect to be judged

We would rather be compared on evidence than on module grids, so these are the four questions the
product is built to answer:

1. Where does the data live, and who else can touch it?
2. Who can see salary and identity documents — and which downloads and exports can you show?
3. What can you hand an auditor about last quarter without asking a vendor for a report?
4. What happens on day one of a DSAR, a breach, or a works-council request?

## What you can verify today

Every claim below is checkable in this repository or on a running deployment; the right-hand column
says where.

| Area              | What is verifiable today                                                                                                                                                                                         | Where to check                                |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Custody           | A Compose stack you run: non-root images, local volumes, no vendor processor in the data path                                                                                                                    | `docker-compose.yml`, `docs/deployment.md`    |
| Encryption        | AES-256-GCM for PII and salary with key-version metadata; uploads rewritten to disk as ciphertext                                                                                                                | `document-service.ts`, `EncryptionKeyVersion` |
| Access evidence   | Audit actions emitted today: record changes (via database triggers), logins, document downloads, DSAR exports, consent and purges; salaries `[redacted]`; bulk-download alerts. Record views are not yet audited | `AuditAction`, `audit-service.ts`             |
| Obligations       | DSAR SLA tracking, retention with legal hold, 72-hour breach clock, consent evidence                                                                                                                             | `prisma/schema.prisma`, usage guide           |
| Release integrity | Trivy gate, keyless cosign signatures, build provenance and an SPDX SBOM                                                                                                                                         | `docs/deployment.md` §11.5                    |
| Engineering       | Strict TypeScript and ESM, shared contracts, enforced dependency boundaries, co-located tests, CI coverage gate                                                                                                  | `packages/contracts`, `pnpm run ci`           |

### The limit of the audit trail today

The audit trail is **application-layer**. `AuditLog` rejects `UPDATE` and `DELETE` through database
triggers, but it has no hash chain, no external anchor and no verification endpoint, so a database
owner can disable those triggers, truncate the table or rewrite rows without leaving a trace. Read
"audit trail" here as _comprehensive recording_, not yet as _tamper evidence_.

Separately, human record views are not audited: the trail captures who changed, downloaded,
exported or erased data, not who opened an employee record or a salary field. The fixed n8n
employee-directory read is audited, but sensitive human reads remain a roadmap item, not a
shipped control.

Making the log tamper-evident — per-entry hash chaining, a periodic anchor to an append-only sink,
and a verification command — is the highest-priority engineering item in this repository. The
position depends on it, and it is not yet built.

## What Peoplevate is not

Each boundary below is a deliberate trade that protects the position. They are listed here so that
nobody discovers them in a demo.

| Boundary                                                                                         | Why it is deliberate                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **No payroll, benefits, expenses, asset provisioning, e-signature, helpdesk or shift rostering** | Module breadth is the incumbent's game, and payroll is where breadth comparisons are decided. Payroll calculation, payslips and statutory filing stay with your accountant, ERP or payroll provider.                                                  |
| **Single legal entity, single currency, English UI**                                             | The data model records one organisation on one host. Multi-entity groups need separate deployments until a policy layer exists.                                                                                                                       |
| **No general public API or webhooks**                                                            | Application, not platform: the API serves this product's own front end. One fixed, read-only n8n employee-directory endpoint exists with expiring Admin-issued credentials and basic fields only; broader scoped API access and webhooks are planned. |
| **No MFA, no SAML single sign-on, no custom roles**                                              | OIDC single sign-on through one Keycloak realm ships; MFA, SAML and custom roles do not. Four fixed roles are a design choice that suits a 100-person organisation and excludes some larger ones.                                                     |
| **No SOC 2 or ISO 27001 attestation**                                                            | You can inspect the controls and the signed artefacts. You cannot yet cite a certification about the vendor.                                                                                                                                          |
| **Single-host deployment only**                                                                  | No high availability, no Kubernetes, no object storage. Production-shaped for one server, not enterprise-shaped.                                                                                                                                      |

If the only criterion is licence cost, a free alternative is the right answer: we do not compete
there.

### Roadmap priorities

Ordered by what the position needs, not by what is easiest:

1. **Tamper-evident audit log** — hash chain, append-only anchor, verification endpoint and CLI.
2. **Sensitive-read auditing** — record which users viewed salary and identity documents.
3. **MFA (TOTP) and SAML** — OIDC single sign-on through Keycloak is shipped; custom roles and field-level grants remain to build.
4. **Backup, restore and upgrade runbook** with tested RTO/RPO, plus a documented key rotation.
5. **Broader read-only API access beyond n8n** — the fixed n8n employee directory ships with
   expiring credentials and read auditing; general API scopes, webhooks and credential
   self-service remain to build.
6. **Deletion evidence** — a certificate that a retention purge actually happened.
7. **Third-party attestation** and a published penetration-test summary.
8. **Localisation** — a second language, currency and per-employee timezone.

## Who it is for

**A good fit when all of these hold:**

- 50–500 employees, one legal entity (or a group content to run separate deployments).
- One country and one primary working language.
- Someone owns the infrastructure — Docker, TLS, backups — though not necessarily a security team.
- A live obligation: an ISO 27001 or SOC 2 programme, DSAR volume, a works council, public-sector
  or health data, or an audit finding about who can see HR records.
- Payroll is not the buying trigger; it already runs through an accountant, ERP or provider.

The economic buyer is often **not** in HR: typically a DPO or compliance lead owns the problem, IT
owns feasibility, HR is the daily user and a managing director signs.

**A poor fit when:** the organisation is under ~30 people, payroll is the first requirement, it is a
1,000-person multinational, it expects a zero-operations SaaS, or procurement requires SOC 2 before
a pilot.

## Capabilities

### The employee record

- **Recruitment to hire** — requisition approval (draft → pending → approved → published → closed),
  postings, candidate pipeline (applied → screening → interview → offer → hired), interview
  scheduling and offer letters.
- **Onboarding** — tasks for document submission, equipment, orientation and system access.
- **Attendance and leave** — clock in/out with IP capture and grace minutes; holiday calendars;
  leave types, policy groups, entitlements and balances with manager → HR approval.
- **Timesheets** — project and task catalog, weekly (Mon–Sun) sheets with a 24-hour daily cap,
  manager approval and email notifications.
- **Performance** — evaluation cycles (probation, mid-year, end-year) with self → manager → HR
  review and optional rebuttals.
- **Offboarding** — clearance checklists, exit interviews and settlements through a state machine
  (initiated → clearance in progress → exit interview → settlement → closed).
- **Organization** — hierarchical departments, positions and employees with manager relationships,
  and employment changes tracked with before/after history.
- **Documents** — typed documents (contract, national ID, passport, …) with encrypted contents,
  expiry tracking and automated expiry alerts.

### The evidence around the record

- **Audit trail** — an action log across the entities above, including record changes, downloads,
  exports, consent and purges, with salaries redacted. Record views are not captured yet.
- **Access control** — four roles (ADMIN, HR_MANAGER, MANAGER, EMPLOYEE) enforced in API middleware
  and guarded in the frontend; see [Roles & Permissions](./docs/roles-permissions.md).
- **Encryption** — AES-256-GCM with versioned keys and a legacy decryption fallback; encrypted
  uploads stored as ciphertext.
- **GDPR operations** — data-subject requests with SLA tracking, retention policies with legal hold,
  breach notification against the 72-hour clock, and consent records.
- **Anomaly detection** — alerts for bulk-download spikes on sensitive records.
- **Scheduled jobs** — document expiry, leave accrual, probation, deactivation, retention purge and
  DSAR SLA checks, run by an in-process scheduler.

## Prerequisites

- **Docker Engine 24+** with Docker Compose v2 (database container, and the full stack)
- **Node.js** `^24` and **pnpm** `^11` (pinned as `pnpm@11.29.2`) for local development

A local PostgreSQL is not required — development uses the `peoplevate-db` container.

## Quick start (Docker)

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
migrations before the backend starts. See [`docs/deployment.md`](./docs/deployment.md) for the
operational guide, including image verification and rollback.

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

## Local development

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

## Common scripts

| Command                               | Description                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------- |
| `pnpm dev`                            | Prepare the database, then run backend and frontend in watch mode               |
| `pnpm build`                          | Build contracts, the web bundle and the API                                     |
| `pnpm typecheck` / `pnpm lint`        | Type-check all packages / lint TypeScript across workspaces                     |
| `pnpm format:check` / `pnpm format`   | Check / apply Prettier formatting                                               |
| `pnpm test`                           | Contracts, frontend and backend unit tests                                      |
| `pnpm test:integration`               | Backend integration tests (requires `pnpm db:up`)                               |
| `pnpm test:e2e`                       | Playwright end-to-end tests (`pnpm test:e2e:install` once for browsers)         |
| `pnpm db:*` / `pnpm db:prepare`       | Prisma generate / migrate / push / seed / studio; prepare client + migrations   |
| `pnpm db:up` / `db:down` / `db:reset` | Start / stop / recreate the development database container                      |
| `pnpm run ci`                         | Full CI pass: typecheck, test typecheck, lint, CSS lint, format check, coverage |

## Environment variables

All apps read the repository-root `.env` (from `.env.example`); real process environment variables
override it. Required backend vars, validated by zod at startup:

- `DATABASE_URL` — PostgreSQL connection string
- `JWT_SECRET` — at least 32 characters
- `FIELD_ENCRYPTION_KEY` — at least 32 characters (AES-256 for PII and salary)

Optional:

- `TEST_DATABASE_URL` — test database (default `peoplevate_test`)
- `E2E_BASE_URL` / `E2E_API_URL` / `E2E_DB_URL` — Playwright targets
- `VITE_USE_MOCK` — set `false` to use the real API instead of mock data
- `VITE_API_BASE`, `VITE_API_PROXY_TARGET`, `VITE_DEV_PORT`, `VITE_USE_POLLING` — frontend API
  base, proxy target, dev port, and polling file watch for containers

> **Note:** `FIELD_ENCRYPTION_KEY` is the root of trust for every encrypted field and document. It is
> an environment variable, not a KMS- or HSM-backed key, and losing it means losing the ability to
> read that data. Back it up separately from the database.

## Architecture

`frontend (Nginx + React SPA, /api proxy)` → `backend (Express 5 + Prisma 7, Node 24)` →
`PostgreSQL 18`, with encrypted uploads, logs and SMTP. The backend is layered as `routes/` (HTTP
and validation) → `services/` (business logic) → `config/prisma.ts`, with co-located `*.test.ts`
files. Database conventions: UUID keys, snake_case columns, `_at` timestamp suffixes and soft
deletes via `deleted_at`.

The schema is **single-tenant by design**: one organisation per deployment, with no legal-entity
boundary and no `tenant_id`. That keeps the custody story simple and is the reason multi-entity
groups are out of scope. See [`docs/architecture.md`](./docs/architecture.md) for the repository
map, dependency rule and deployment topologies, and
[`docs/api-overview.md`](./docs/api-overview.md) for the REST reference.

## Security and compliance

**Controls shipped:**

- PII and salary encrypted at rest with AES-256-GCM, versioned key management and a legacy
  decryption fallback; plaintext salaries appear as `[redacted]` in the audit log.
- Uploaded documents re-encrypted as ciphertext on disk before storage.
- 15-minute access tokens with 7-day rotating refresh tokens (hashed at rest, reuse detection);
  argon2 password hashing; account lockout after 5 failed attempts.
- Optional OIDC single sign-on through Keycloak (authorization code + PKCE, state/nonce checks,
  verified-email account linking only, optional Keycloak group→role mapping with local role
  fallback, provider refresh-token revalidation on local refresh, RP-initiated logout).
- RBAC enforced in frontend routes and backend middleware; Helmet, CORS allow-listing and request
  body limits applied by default.
- GDPR data-subject rights with SLA tracking, retention policies with legal hold, breach
  notification (72-hour deadline) and consent evidence.
- Non-root images; releases scanned, signed and published with provenance and SBOM for independent
  verification.

**What these controls do not yet prove:**

- The audit log blocks `UPDATE` and `DELETE` with triggers, but has no hash chain or anchor: a
  database owner can disable the guards and rewrite history (see
  [the limit of the audit trail today](#the-limit-of-the-audit-trail-today)).
- There is no second authentication factor: password or OIDC SSO is single-factor. Local password
  login remains available alongside SSO, SAML is not supported, and federated session changes
  rely on the refresh check (no back-channel logout), so a provider-side disable takes effect at the
  next refresh while an access token can remain valid for up to 15 minutes.
- The encryption key is a single environment secret with no KMS/HSM custody or rotation procedure.
- No third-party attestation exists for the vendor itself.

The careful claim is therefore this: comprehensive recording on infrastructure you control, with
tamper evidence still to be built. Anything stronger would not survive an auditor's first question.
To report a vulnerability, see [SECURITY.md](./SECURITY.md).

## Documentation

| Document                                           | Purpose                                                   |
| -------------------------------------------------- | --------------------------------------------------------- |
| [Usage Guide](./docs/usage-guide.md)               | Module behavior, role workflows and frontend routes       |
| [Roles & Permissions](./docs/roles-permissions.md) | RBAC role matrix and capability mapping                   |
| [API Overview](./docs/api-overview.md)             | REST endpoint reference                                   |
| [Architecture](./docs/architecture.md)             | Repository map, dependency rule and deployment topologies |
| [Deployment](./docs/deployment.md)                 | Production deployment, image verification and rollback    |

## Tech stack

- **Backend** (`apps/api`) — Node 24, Express 5, TypeScript (strict, ESM), Prisma 7 with
  PostgreSQL 18; JWT, argon2, zod, helmet, nodemailer, winston, node-cron; Vitest + supertest.
- **Frontend** (`apps/web`) — React 19, TypeScript, Vite 8, Tailwind CSS v4, Radix UI,
  framer-motion, Formik, React Router 8; Vitest + Testing Library + MSW.
- **End-to-end** (`apps/e2e`) — Playwright against a real backend and seeded database.
- **Shared** — `@peoplevate/contracts` (wire contracts, labels, API primitives) plus shared ESLint,
  Vitest and TypeScript configs.

## Repository layout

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
`pnpm run ci` before opening a pull request. Changes that widen scope should say which claim they
strengthen; changes that weaken a security control are not accepted.

## License and longevity

Apache License 2.0 (SPDX: `Apache-2.0`). See [LICENSE](./LICENSE); third-party notices are in
[THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md).

The licence is also the answer to the question every self-hosted buyer asks: if this project stops
being maintained, you can fork it. [`docs/deployment.md`](./docs/deployment.md) documents how the
stack is built, migrated and rolled back so that answer stays credible.
