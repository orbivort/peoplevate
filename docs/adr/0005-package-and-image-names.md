# ADR 0005 — package names are decoupled from image names

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The workspace rename moved `packages/backend` to `apps/api` and `packages/frontend` to `apps/web`,
and renamed the packages to `@peoplevate/api` and `@peoplevate/web`. The deployed artifacts keep
their historical names: images are published as `ghcr.io/<repo>/backend` and
`ghcr.io/<repo>/frontend`, the Compose services are `backend` and `frontend`, and the Codecov flags
are `backend` and `frontend`.

Renaming the images as part of the move would have broken every existing deployment's pull
reference, the release notes, and the documented `ghcr.io/.../backend` tags. Renaming the packages
to `@peoplevate/backend`/`frontend` instead would keep the old, misleading vocabulary in code.

## Decision

Treat the workspace name and the published artifact name as two independent identifiers:

- **Source identity** follows the role of the workspace: `@peoplevate/api` in `apps/api`,
  `@peoplevate/web` in `apps/web`. Filters, scripts, tsconfig paths and imports use these names.
- **Deployed identity** stays stable: image names `backend`/`frontend`, Compose services
  `backend`/`frontend`, Codecov flags `backend`/`frontend`, and the volumes
  `peoplevate-uploads`/`peoplevate-logs` are unchanged by the rename.
- The mapping is explicit data, not string substitution: the CI/release matrices carry both keys
  (`{ dir, image }` and `{ dir, filter, image, flag, coverage }`), so changing a package name never
  silently retags an image.
- Docs name images by their published name and code by its package name; the two only meet in the
  CI/release matrices and in Compose.

## Consequences

- The M1 move did not require an image rename or a release-process change, and existing deployments
  keep pulling the same tags.
- `@peoplevate/backend` and `@peoplevate/frontend` must never reappear: a package reference is a
  source concern and an image reference is an artifact concern.
- Renaming an image is now a separate, reversible decision that touches `release.yml`,
  `docker-compose.yml` and the docs — not a side effect of moving code.
- Contributors have to translate between the two vocabularies once; the matrices and the layout
  table in `docs/architecture.md` are the reference for that mapping.
