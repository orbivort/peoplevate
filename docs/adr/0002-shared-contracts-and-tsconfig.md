# ADR 0002 — shared contracts and TypeScript config

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The API's Prisma enums and the web app's role/status labels were maintained independently. The same
wire values (`HR_MANAGER`, `PENDING`, requisition stages, ...) and display labels were duplicated
in the web adapters, so a rename on one side could silently drift from the other. TypeScript
strictness flags and Prisma output handling were also copied per package.

## Decision

1. Add `packages/contracts` (`@peoplevate/contracts`, versionless, runtime-agnostic):
   - `roles.ts` — wire roles and label mapping in both directions.
   - `enums.ts` — wire-to-label maps for employment, gender, user, requisition, candidate,
     attendance, leave, review, offboarding, clearance and timesheet values.
   - `api.ts` — `PaginationMeta` and `PageQuery`.
   - Built to `dist/` with `tsc -p tsconfig.build.json`; consumers import the built output.
   - The `exports` map lists only `.`, `./roles`, `./enums` and `./api`. There is no wildcard, so
     deep imports into `src/` are not a supported entry point.
2. Add `packages/tsconfig` with `base.json` and `react.json`; apps keep only their own
   `rootDir`/`outDir`/`paths`/`jsx` overrides.
3. Preserve existing imports: `apps/web/src/types` re-exports the shared display types and the
   adapters call the contracts helpers (aliases such as `mapRole`/`toBackendRole` stay). Only wire
   values, label maps and API primitives move: entity/DTO interfaces stay in
   `apps/web/src/types`, because the shape of an API response remains the API's concern.
4. Add an API parity test (`apps/api/src/config/contract-parity.test.ts`) asserting every shared
   wire value equals its Prisma enum, so the two cannot drift silently.
5. Generate the Prisma client into `apps/api/generated` (outside `src/`) so it is not compiled as
   application source by default. Update the `#prisma` import map, Vitest aliases, ignores,
   coverage rules and container copies accordingly.

## Consequences

- Changing a role or enum now requires a contracts change, and the parity test fails until the
  Prisma schema agrees.
- Contracts must be built before typecheck/test/build. Every entry point does this explicitly
  (`contracts:build`, CI setup action, both Dockerfiles) rather than relying on a `prepare` script.
- The contracts package is internal and versionless: it is never published and consumers use the
  workspace protocol.
- The web app keeps its `@/types` import surface, so the refactor did not force a broad rename.
