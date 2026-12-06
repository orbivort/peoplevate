# ADR 0009 — Dockerized development database

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The host development loop (`pnpm dev`, `pnpm dev:api`) expected a PostgreSQL server installed and
running on the developer's machine, listening on `localhost:5432` with the `peoplevate` role and
database already created. That was a second, undocumented provisioning path next to the two Compose
stacks: the README listed PostgreSQL as a prerequisite, the integration suite messages pointed at a
"local PostgreSQL server", and a fresh contributor could not start the API after `pnpm install`
without installing a database server first. The setup also drifted from the Compose stack, where the
same database runs in a container with a persistent volume.

## Decision

Make the development database a container in every workflow:

1. **`docker-compose.db.yml`** defines only the `db` service (`postgres:18-alpine`): container name
   `peoplevate-db`, loopback port `127.0.0.1:${POSTGRES_PORT:-5432}`, credentials from the root
   `.env` (`POSTGRES_DB`/`POSTGRES_USER`/`POSTGRES_PASSWORD`, defaulting to `peoplevate`), a
   `pg_isready` healthcheck, and the existing `peoplevate-db-data` volume.
2. The Compose project name (`peoplevate`) and the volume name match `docker-compose.yml`, so the
   host dev loop and the full container stack reuse the same data. The container name is shared, so
   the two workflows run one at a time.
3. Root scripts wrap it: `pnpm db:up` (`up -d --wait`), `pnpm db:down`, `pnpm db:logs` and
   `pnpm db:reset` (`down -v` then up).
4. `pnpm dev`, `pnpm dev:api` and `pnpm dev:test` run `db:up` first. Starting the servers therefore
   starts the database, and the default `DATABASE_URL` (`localhost:5432`) needs no change.
5. Documentation (README, CONTRIBUTING, deployment, architecture, E2E guide) drops PostgreSQL from
   the development prerequisites and references the container instead. Integration/E2E diagnostics
   now point at `pnpm db:up` rather than a locally installed server.

A dedicated file is preferred over `docker compose up -d db` on the production file: Compose
interpolates the whole production file, including the `${JWT_SECRET:?}` guards on the backend, so a
developer without deployment secrets cannot start just the database from it. A separate minimal file
also keeps the development database independent of the production service graph.

## Consequences

- A fresh clone needs only Docker, Node and pnpm: `pnpm install && cp .env.example .env && pnpm dev`
  brings up a working API, database and web dev server, with migrations applied by the developer's
  `pnpm db:migrate` (or automatically in the container workflows).
- Data persists across `pnpm db:down`; `pnpm db:reset` is the explicit destructive command.
- The database now depends on Docker being available for host development. CI keeps using service
  containers and its own `INTEGRATION_DATABASE_URL`/`E2E_DB_URL` overrides, so the new file is only
  validated (`docker compose config`) there and never started.
- The development database is reachable only on loopback, matching the previous local-install
  exposure.
