# ADR 0004 — Docker dev overlay and production hardening

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Production Compose worked, but there was no containerised development loop, outbound email during
development went to a real SMTP server (or failed loudly), and the production images had avoidable
hardening gaps: the web container ran privileged Nginx on port 80, the API declared an anonymous
`VOLUME`, and there was no image-level healthcheck.

## Decision

1. **Development overlay** (`docker-compose.dev.yml`):
   - `build.target: dev` for both apps; the API runs `tsx watch`, the web app runs Vite on
     `0.0.0.0:5173`.
   - Bind-mount the repository at `/workspace`, with anonymous volumes for root/package
     `node_modules`, contracts `node_modules` and `apps/api/generated` so container dependencies
     are not shadowed by the host.
   - Container-specific env overrides: database host `db`, `VITE_API_PROXY_TARGET=http://backend:4000`,
     `VITE_USE_POLLING=true` (Docker Desktop bind mounts), and container upload/log paths.
   - Add Mailpit for all outbound mail (`mailpit:1025`, UI on
     `127.0.0.1:${MAILPIT_UI_PORT:-8025}`).
   - One-shot `migrate` and `seed` services under `profiles: ["tools"]`.
   - Dev uploads/logs use dedicated volumes so the root-run dev container never changes the
     ownership of the production volumes.
   - Dev images have distinct tags (`peoplevate-dev-*`), so a dev `up` cannot run a production
     image (or vice versa) after switching stacks.
2. **Production hardening**:
   - Web runs on `nginxinc/nginx-unprivileged` (UID 101) listening on `8080`; Compose maps
     `${APP_PORT:-80}:8080`.
   - API runs as the unprivileged `app` user; `uploads`/`logs` are created and chowned before
     `USER`, and the `VOLUME` declaration is removed in favour of explicit Compose volumes.
   - Both images declare healthchecks; Compose keeps its own probes and caps logs at 10 MB x 3.
3. **Build efficiency**: BuildKit pnpm store cache mounts, contracts built before Prisma generate
   and the app build, and filtered installs including workspace dependencies.

## Consequences

- `pnpm docker:dev` gives a reproducible full stack without local Node/PostgreSQL; `pnpm docker:seed`
  and `pnpm docker:migrate` are the one-shot data commands.
- On Windows/macOS bind mounts Vite polls for changes; the API's `tsx watch` may not receive host
  events, so API-only edits require a container restart (documented in the README).
- Production never needs root or a privileged port, and volume ownership is deterministic on first
  creation.
- The dev overlay relies on Compose's `!override` tag (v2.24+).
