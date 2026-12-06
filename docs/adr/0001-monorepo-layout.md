# ADR 0001 — apps/packages monorepo layout

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The application started as two sibling packages (`packages/backend`, `packages/frontend`) plus an
E2E package and a few config packages. That naming made deployable services and shared libraries
look interchangeable, and nothing stopped a library from importing an app. The repository needed a
layout that communicates intent and a rule that is enforced by tooling.

## Decision

Use two workspace roots:

- `apps/*` — deployable or directly runnable artifacts: the API (`apps/api`), the web SPA
  (`apps/web`) and the Playwright suite (`apps/e2e`).
- `packages/*` — internal libraries and tooling: `contracts`, `eslint-config`, `vitest-config`,
  `tsconfig`.

The dependency direction is `apps -> packages`. An app may depend on a package; a package may
never depend on an app. Apps do not import each other's source — shared wire values live in
`packages/contracts`.

Enforcement is two-layered:

1. `eslint-plugin-boundaries` (configured in `@peoplevate/eslint-config`) classifies directories
   as `app`, `contracts` or `tooling`, uses a `default: disallow` policy and allows only
   `app -> {app, contracts, tooling}`, `contracts -> contracts`, `tooling -> tooling`.
2. `scripts/check-workspace-structure.mjs` validates the directory shape and rejects a
   `packages/*` manifest that depends on an app package.

## Consequences

- Deployable units are obvious from the path, and Dockerfiles/CI/release matrices reference
  `apps/*` directly.
- A package import of app code fails lint and the structure check, not just review.
- The E2E app sits under `apps/` because it is runnable, even though it is never published.
- Renaming or moving a workspace requires updating the boundary elements, the structure script and
  path references together; the checks fail loudly if one is missed.
