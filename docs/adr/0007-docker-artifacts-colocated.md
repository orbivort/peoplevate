# ADR 0007 — Docker artifacts live next to the code they build

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Both images need the monorepo root as their build context: the API compiles `packages/contracts`
and generates the Prisma client, and the web app bundles against the same contracts package. A
`docker/` directory was one option for collecting the Compose files, Dockerfiles and Nginx config;
colocating them with each app was the other. The repository also had per-package `.dockerignore`
files that contradicted the root one.

## Decision

Keep the Docker surface split by ownership, with no catch-all `docker/` directory:

- The repository root holds `docker-compose.yml` and `docker-compose.dev.yml`, because a Compose
  file describes the whole stack and both need the root build context.
- Each app owns its `Dockerfile` next to its source (`apps/api/Dockerfile`, `apps/web/Dockerfile`).
  The web Nginx configuration (`apps/web/nginx.conf`) sits beside the app it serves.
- `.dockerignore` exists only at the root and is authoritative. The per-package ignores were
  deleted so the context cannot be filtered by two disagreeing files.
- Compose and CI reference the Dockerfile by path (`apps/<app>/Dockerfile`), so a new deployable is
  added by creating its Dockerfile and a service, not by editing a shared build script.

## Consequences

- A Dockerfile change is reviewed with the app change, in the same PR and under the same
  `CODEOWNERS` entry (`/apps/api`, `/apps/web`).
- The root stays small: two Compose files and one ignore file are the only shared Docker inputs,
  and there is no directory whose contents must be kept in sync with the app list.
- The build context is always the repository root, which is why every `COPY` path is fully
  qualified; a Dockerfile cannot be built from inside its own app directory.
- CI validates the result with `docker compose config` for both stacks and a build of each image,
  so a path or target that drifts fails the `docker` job.
