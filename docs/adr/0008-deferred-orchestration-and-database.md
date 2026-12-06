# ADR 0008 — deferred build orchestration and database package

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The refactor deliberately avoided two tempting additions: a task orchestrator (Nx or Turborepo) and a
`packages/database` that would own the Prisma schema, migrations and generated client. At the current
size the pnpm workspace is enough: seven workspace packages, three apps (two of them deployed, plus
the runnable E2E suite), one Prisma consumer, and a root script chain that builds contracts before
anything that consumes them. A deferral without a trigger becomes permanent by accident, so both
decisions need observable thresholds.

## Decision

Keep pnpm workspaces and the root script chain. Revisit **Nx or Turborepo** when any of these is true:

1. The workspace grows past **12 packages** (currently 7).
2. A median pull-request run of `ci.yml` exceeds **30 minutes** of wall-clock time (the jobs
   currently time out at 20–30 minutes each).
3. A **third deployable** application is added (currently `apps/api` and `apps/web`; `apps/e2e` is
   not deployed).
4. One root task fans out to **more than 5 packages**, so ordering by hand in root scripts becomes
   error-prone.

Revisit **`packages/database`** when any of these is true:

1. A **second runtime package** imports the generated Prisma client (currently only `apps/api`).
2. Migrations must run from **more than one place** — a dedicated migration job/service, or a second
   deployable — instead of the API image's startup command.
3. The Prisma CLI and query engine exceed **25% of the API runtime image**, i.e. shipping them to
   every API replica costs more than extracting a client-only package would.

Until then, keep the current mechanisms: `contracts:build` at the head of `dev`/`build`/`typecheck`/
`test`/`ci`, the CI setup action building contracts and generating the client, and path filters that
decide which heavy jobs run. The `pnpm --filter "...[origin/main]"` listing in the change-detection
job is diagnostic only.

## Consequences

- The deferral is falsifiable: each trigger is a number visible in the repository or in CI, and
  reaching one requires a superseding ADR that records the measured values.
- Adopting Nx/Turborepo changes the command layer (`dev`/`build`/`test`) but not the layout or the
  dependency rule, so it stays a reversible decision.
- Extracting `packages/database` would move the schema, migrations and `#prisma` mapping out of
  `apps/api`; until a second consumer exists, that would add an indirection with one caller.
- The thresholds are reviewed at each major release, together with this ADR's "currently" figures.
