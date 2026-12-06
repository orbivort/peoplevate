# ADR 0003 — single root environment file

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The API, web app, E2E harness and Compose stack each had their own env template and loader
(`apps/api/.env.example`, `apps/web/.env.example`, `apps/e2e/.env.example`,
`.env.docker.example`, plus an ignored `.env.test`). Values drifted, `cp` instructions differed per
package, and the test suites depended on a file that was easy to miss.

## Decision

Commit exactly one template, `.env.example` at the repository root, and load that file everywhere:

- `apps/api/src/config/load-env.ts` resolves the root from `import.meta.url` and is imported by the
  server entry point, `prisma.config.ts`, the seed, maintenance scripts and Vitest.
- Vite uses `envDir` at the repository root and `loadEnv(mode, envDir, 'VITE_')`; real
  `process.env` values take precedence.
- `apps/e2e/scripts/run-e2e.mjs` and Docker Compose read the same file.
- The per-package templates were deleted; `.env` is ignored globally with only `.env.example`
  tracked.

Test safety is part of the decision:

- When `NODE_ENV=test`, `TEST_DATABASE_URL` is mapped onto `DATABASE_URL`, unless an explicit
  `DATABASE_URL`/`INTEGRATION_DATABASE_URL` was already present before the file was read.
- Integration setup resolves `INTEGRATION_DATABASE_URL` -> `TEST_DATABASE_URL` -> `DATABASE_URL` and
  refuses a database named `peoplevate` (the development database).
- Test setups force low Argon2 costs, the test password policy and a high login-rate ceiling, so a
  production-shaped `.env` cannot make suites slow or flaky.

## Consequences

- Onboarding is one `cp .env.example .env`; Compose, local dev, tests and E2E cannot disagree about
  variable names.
- A single file means changing a value affects every consumer. Process-environment overrides are
  the supported escape hatch for CI and one-off runs.
- The API resolves the root from its own module URL, so commands remain cwd-independent.
- Secrets stay in one ignored file, reducing the chance of committing a package-local `.env`.
