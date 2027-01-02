# Peoplevate Deployment Guide

This guide explains how to build, configure, and operate **Peoplevate** in a production
environment. It is aimed at operators, DevOps engineers, and administrators.

Production here means one host running one organisation's data. High availability, Kubernetes,
object storage, payroll and multi-entity operation are out of scope by design — see the
[project README](../README.md#what-peoplevate-is-not).

---

## Prerequisites

- **Docker Engine 24+** with Docker Compose v2 — runs the database for development and the
  recommended production stack
- **Node.js** `^24`
- **pnpm** `^11` (the repo pins `pnpm@11.29.2` via `packageManager`)
- **PostgreSQL** (>= 18) — only for a manual, non-Docker production deployment. Development and the
  Compose stack run PostgreSQL in the `db` container.

---

## 1. Obtain the Code & Install Dependencies

```bash
git clone <repository-url> peoplevate
cd peoplevate
pnpm install
```

---

## 2. Configure Environment Variables

Peoplevate uses **one environment file for the whole monorepo**. The API, the web build, the test
suites, the E2E harness and Docker Compose all read the same file, so there is nothing to keep in
sync between packages.

```bash
cp .env.example .env
```

`apps/api/src/config/load-env.ts` loads the file for the API and its tooling, Vite reads it via
`envDir`, and `docker compose` consumes it through `envFile` (with container-specific overrides for
hostnames and paths). Variables already present in the process environment always take precedence.

Required variables (validated by zod at startup — the server exits on invalid values):

| Variable               | Description                                                               |
| ---------------------- | ------------------------------------------------------------------------- |
| `DATABASE_URL`         | PostgreSQL connection string                                              |
| `JWT_SECRET`           | **At least 32 characters.** Used to sign access/refresh tokens.           |
| `FIELD_ENCRYPTION_KEY` | **At least 32 characters.** AES key that encrypts PII and salary at rest. |

Test-only variables (development and CI):

| Variable                   | Description                                                                                        |
| -------------------------- | -------------------------------------------------------------------------------------------------- |
| `TEST_DATABASE_URL`        | Database for the unit/integration suites (default `peoplevate_test`). Never the dev database.      |
| `E2E_DB_URL`               | Disposable `peoplevate_e2e` database dropped and reseeded by `pnpm test:e2e`.                      |
| `E2E_BASE_URL`             | Frontend origin Playwright drives (default `http://localhost:5173`).                               |
| `E2E_API_URL`              | Backend origin the harness boots (default `http://localhost:4000`).                                |
| `E2E_SKIP_DB_RESET`        | `true` reuses the existing E2E database instead of resetting it.                                   |
| `E2E_OIDC_ENABLED`         | `false` skips the Keycloak container and the SSO spec in `pnpm test:e2e` (default `true`).         |
| `E2E_KEYCLOAK_URL`         | Reuses an external Keycloak (realm `peoplevate-e2e`) instead of starting a container.              |
| `E2E_KEYCLOAK_IMAGE`       | Overrides the Keycloak image used by the E2E harness (default `quay.io/keycloak/keycloak:26.8.2`). |
| `INTEGRATION_DATABASE_URL` | Optional CI override for the integration database; wins over `TEST_DATABASE_URL`.                  |

Important production variables (see `apps/api/src/config/env.ts` for all options):

| Variable                                                            | Default                 | Description                                                         |
| ------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------- |
| `NODE_ENV`                                                          | `development`           | Set to `production` for production runs.                            |
| `PORT`                                                              | `4000`                  | Backend listen port.                                                |
| `CORS_ORIGIN`                                                       | `http://localhost:5173` | Allowed frontend origin. Set to your frontend URL.                  |
| `JWT_ACCESS_EXPIRES_IN`                                             | `15m`                   | Access token lifetime.                                              |
| `JWT_REFRESH_EXPIRES_IN`                                            | `7d`                    | Refresh token lifetime.                                             |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | localhost defaults      | Outbound email for invitations, password resets, and notifications. |
| `DPO_CONTACT_EMAIL`                                                 | `dpo@peoplevate.local`  | Data protection officer contact used by GDPR workflows.             |
| `TERMINATED_RECORD_RETENTION_YEARS`                                 | `7`                     | Retention period for terminated records before purge.               |

### Frontend

The web app reads the same root `.env`; no separate `.env.local` is needed.

| Variable                                  | Default                 | Description                                                                       |
| ----------------------------------------- | ----------------------- | --------------------------------------------------------------------------------- |
| `VITE_USE_MOCK`                           | `false` in the template | Set to `false` to use the real API instead of bundled mock data.                  |
| `VITE_API_BASE`                           | —                       | Optional override for the API base URL.                                           |
| `VITE_API_PROXY_TARGET` / `VITE_DEV_PORT` | `:4000` / `5173`        | Dev-server proxy target and port.                                                 |
| `VITE_PREVIEW_PORT`                       | `4173`                  | Port for `vite preview`, which proxies `/api` like the dev server.                |
| `VITE_ALLOWED_HOSTS`                      | —                       | Extra hostnames the dev server accepts (comma-separated).                         |
| `VITE_BASE_PATH`                          | `/`                     | Sub-path for static hosting. Root deployments (Docker, Cloudflare Pages) use `/`. |
| `VITE_SOURCEMAP`                          | `false`                 | Emit source maps for production builds (without `sourcesContent`).                |
| `VITE_USE_POLLING`                        | `false`                 | Use polling file watching (Docker bind mounts on Windows/macOS).                  |

### Single sign-on (OIDC with Keycloak)

Optional and **off by default** (`OIDC_ENABLED=false`). When enabled, the login page offers a
provider button next to the email/password form, which stays available. The API performs OIDC
discovery and the authorization-code flow with PKCE S256 and a confidential client.

| Variable                        | Default                 | Description                                                                                                                                      |
| ------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `OIDC_ENABLED`                  | `false`                 | Turns SSO on. Requires the fields below.                                                                                                         |
| `OIDC_ISSUER_URL`               | —                       | Realm issuer URL, e.g. `https://keycloak.example.com/realms/peoplevate`. HTTPS required in production and must exactly match discovery `issuer`. |
| `OIDC_CLIENT_ID`                | —                       | Confidential client ID registered in Keycloak.                                                                                                   |
| `OIDC_CLIENT_SECRET`            | —                       | Client secret. Server-side only; the frontend never receives it.                                                                                 |
| `OIDC_REDIRECT_URI`             | —                       | `https://<frontend-origin>/api/auth/oidc/callback`; must match a Keycloak valid redirect URI.                                                    |
| `OIDC_POST_LOGOUT_REDIRECT_URI` | —                       | `https://<frontend-origin>/login`; must match a Keycloak post-logout redirect URI.                                                               |
| `OIDC_SCOPES`                   | `openid profile email`  | Requested scopes.                                                                                                                                |
| `OIDC_ROLES_CLAIM`              | `groups`                | Claim containing role-mapping groups (dot path supported).                                                                                       |
| `OIDC_ROLE_MAP`                 | —                       | Optional JSON object mapping local roles to group names, e.g. `{"ADMIN":["pv-admins"],"MANAGER":["pv-managers"]}`.                               |
| `OIDC_LABEL`                    | `Sign in with Keycloak` | Button label shown on `/login`.                                                                                                                  |
| `OIDC_CLOCK_TOLERANCE_SEC`      | `60`                    | Allowed clock skew when validating ID token timestamps.                                                                                          |

Keycloak client recipe (a working example is committed as the E2E test realm
[`apps/e2e/keycloak/peoplevate-e2e-realm.json`](../apps/e2e/keycloak/peoplevate-e2e-realm.json)):

1. Create a realm and a **confidential** OpenID Connect client with **Standard flow** enabled,
   PKCE method `S256`, the redirect URI from `OIDC_REDIRECT_URI`, and the post-logout redirect URI
   from `OIDC_POST_LOGOUT_REDIRECT_URI`.
2. Add a client scope with the **Group Membership** mapper (`groups` claim, full path off) to the
   client's default scopes, then assign users to groups such as `pv-managers`.
3. Set `OIDC_ROLE_MAP` only for groups that should grant a role. Unmapped groups leave the local
   role unchanged; when several mapped groups apply, precedence is
   `ADMIN > HR_MANAGER > MANAGER > EMPLOYEE`. Removing a user from a mapped group does not demote
   them automatically.

Behaviour and limits:

- **No auto-provisioning.** The verified email must belong to an existing active (or
  `PENDING_SETUP`, which is activated) local account, or an existing `(issuer, subject)` binding
  must match. Deactivated accounts and emails already bound to another subject are refused.
- **Sessions.** Local access/refresh tokens keep their lifetimes (15 min / 7 days, rotation and
  reuse detection). For SSO sessions the provider refresh token is stored encrypted and redeemed
  on each local refresh; if the provider rejects it (user disabled, SSO session ended), the local
  session family is revoked and refresh returns `401 OIDC_SESSION_EXPIRED`. There is no
  back-channel logout, so an access token can remain valid up to 15 minutes.
- **Sign-out** redirects to the provider's end-session endpoint (Keycloak shows its logout
  confirmation page) and then back to `/login`. The local refresh cookie is cleared before the
  redirect.
- **Hardening.** Discovery must succeed on the configured issuer and advertise endpoints on the
  same origin; ID tokens are verified with an asymmetric-algorithm allowlist; callback/redirect
  URLs come from configuration and whitelisted query parameters only.

### Secrets & Security

- Generate strong random secrets for `JWT_SECRET` and `FIELD_ENCRYPTION_KEY` (>= 32 chars).
- Production startup (`NODE_ENV=production`) rejects the example placeholder values
  (`replace-with-…`) and the default development database password (`peoplevate`), so a stack
  that was started from an unedited `.env.example` fails closed instead of running with known
  credentials. Use `openssl rand -hex 32` for both secrets and set a unique `POSTGRES_PASSWORD`.
- **Never commit** `.env` files or secrets to version control.
- The frontend container ships an Nginx config that proxies `/api` and `/health` to the backend, so
  the Compose stack needs no extra proxy for same-origin traffic. You still need a TLS-terminating
  reverse proxy in front of it (see [Reverse Proxy](#6-reverse-proxy-recommended)). If you serve the
  static build yourself instead of using the container, mirror those two proxies in your own server.

---

## 3. Set Up the Database

### Local development

No locally installed PostgreSQL is needed. `pnpm db:up` starts the `peoplevate-db` container
defined in [`docker-compose.db.yml`](../docker-compose.db.yml) on `127.0.0.1:5432`, using the
`POSTGRES_*` credentials from `.env`; `pnpm dev` starts it automatically. Data persists in the
`peoplevate-db-data` volume across restarts, and `pnpm db:reset` recreates the database from
scratch.

### Manual / production database

Point `DATABASE_URL` at your PostgreSQL instance, then apply the schema:

```bash
# Generate the Prisma client from the schema
pnpm db:generate

# Apply the schema (migrations recommended for production)
pnpm db:migrate
```

For existing databases you may use `pnpm db:push`, but prefer migrations in production.

Optional seed data:

```bash
pnpm db:seed
```

The seed is idempotent and also creates three example projects with tasks (`ERP-001`,
`WEB-002`, `OPS-003`) so the [timesheets](./usage-guide.md#timesheets) module can be tried
immediately.

---

## 4. Build the Applications

```bash
pnpm build
```

This builds the shared contracts (`packages/contracts/dist`) and the web bundle
(`apps/web/dist`). The API is type-checked with `tsc --noEmit` rather than compiled: it runs
TypeScript directly through `tsx`, because the generated Prisma client uses extensionless relative
imports that Node's ESM loader cannot resolve.

---

## 5. Run in Production

### Backend

Apply pending migrations, then start the API from the repository root:

```bash
pnpm db:prepare
NODE_ENV=production pnpm --filter @peoplevate/api start
```

`pnpm db:prepare` generates the Prisma client and runs `prisma migrate deploy`; the `start` script
launches `tsx src/index.ts`, so no build output is needed. The container image runs the same
command, which keeps host and container behaviour identical.

Use a process manager (e.g. systemd, PM2) to keep the process alive and restart on failure.

### Frontend

Serve the static files from `apps/web/dist` with a web server such as Nginx or
serve the SPA with a Node static server. The SPA uses client-side routing, so configure
fallback to `index.html` for unknown paths (so routes like `/app/employees/1` work on
refresh).

---

## 6. Reverse Proxy (Recommended)

Terminate TLS at a reverse proxy (Nginx, Caddy, or a load balancer) and forward requests
to the backend. Example Nginx configuration outline:

```nginx
# Frontend SPA
server {
  listen 443 ssl;
  server_name peoplevate.example.com;

  # TLS certificates ...

  # Static frontend
  root /var/www/peoplevate/frontend/dist;
  try_files $uri /index.html;

  # API reverse proxy
  location /api/ {
    proxy_pass http://127.0.0.1:4000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }

  # Health check (no auth)
  location = /health {
    proxy_pass http://127.0.0.1:4000/health;
  }
}
```

Set `CORS_ORIGIN` to the public frontend origin when serving from a separate host.

---

## 7. Scheduled Jobs

Peoplevate uses **node-cron** for automated maintenance jobs that run inside the backend
process:

- Document expiry checks
- Leave accrual
- Probation review creation
- Account deactivation checks
- Retention data purge
- DSAR SLA reminders
- Breach escalation

These run automatically when the backend is running. Ensure the backend stays up (process
manager with restart) so scheduled jobs continue to fire.

---

## 8. Health Checks & Monitoring

- **API health endpoint:** `GET /health` returns `{ "status": "ok", "timestamp": ... }`. It is not
  rate limited, so orchestrators can probe it freely.
- **Frontend health endpoint:** `GET /healthz` returns `ok` from Nginx itself; it does not depend on
  the API, so it reports the web server, not the whole stack.
- Configure your load balancer or monitoring system to poll `/health` (and `/healthz` if you route to
  Nginx directly). Both images declare `HEALTHCHECK`s, so `docker compose ps` already shows a state.
- Monitor application logs (winston) and the audit log for security events. `UPDATE` and `DELETE`
  are blocked by triggers, but there is no hash chain and a database owner can disable them; see
  [the audit limitation](../README.md#the-limit-of-the-audit-trail-today).

---

## 9. Operational Checklist

- [ ] `NODE_ENV=production`, `CORS_ORIGIN` set to the real frontend origin.
- [ ] Strong `JWT_SECRET` and `FIELD_ENCRYPTION_KEY` (>= 32 chars), stored securely.
- [ ] SMTP configured so invitations and notifications are delivered.
- [ ] TLS terminated at a reverse proxy; plain HTTP not exposed.
- [ ] Database backed up regularly and migrations versioned.
- [ ] Backend kept running so scheduled cron jobs fire.
- [ ] Data retention and DSAR policies configured to meet your compliance obligations.
- [ ] Deploying published images? They are pinned to a release tag (or digest) and pass
      `cosign verify` (see [§11.5](#115-verify-what-you-run)).
- [ ] Uploads larger than 25 MB? `NGINX_CLIENT_MAX_BODY_SIZE` raised above `MAX_FILE_SIZE_MB`.

---

## 10. Docker Deployment

Docker is the recommended way to self-host Peoplevate on a single host. It bundles the
backend, frontend, and database into isolated, reproducible containers.

### Choosing a stack

The repository ships three Compose layouts for the same topology. They differ only in where the
images come from, and they share service names, volumes and `.env` wiring — so data survives a
switch between them, but two stacks must never run at once (the container names collide).

| Need                                                         | Compose file                                    | Start with                                                         |
| ------------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------ |
| Production on a host with this checkout (build once, run it) | `docker-compose.yml`                            | `docker compose up -d --build`, or `pnpm docker:prod` (foreground) |
| Production from published images (no Node or build step)     | `docker-compose.images.yml`                     | `pnpm docker:images:pull`, then `pnpm docker:images:up`            |
| Development with hot reload and captured email               | `docker-compose.yml` + `docker-compose.dev.yml` | `pnpm docker:dev`                                                  |

`docker-compose.images.yml` is **not** a "more secure" variant of `docker-compose.yml`: it runs the
same services from the images each release publishes to GHCR, and it builds nothing. Use it when the
host has no Node toolchain or build cache (it still needs the deployment files — the Compose file,
`package.json` and `scripts/docker-images.sh`); use `docker-compose.yml` when you want to build from a
full checkout. Both are production-capable.

The root scripts are thin wrappers around `docker compose`; the published-image scripts are
required for normal use because they derive the image tag from `package.json`:

- `docker:prod` — builds and runs the **source stack** in the foreground (`docker compose up --build`,
  without `-d`). It is the production-mode entry point for `docker-compose.yml`.
- `docker:images:pull` / `docker:images:up` / `docker:images:ps` / `docker:images:down` /
  `docker:images:logs` — run `scripts/docker-images.sh`, which derives the image tag `v<version>`
  from the root `package.json` (so it always matches the release) and invokes
  `docker-compose.images.yml`. `docker:images:up` passes `-d`. For a rollback or digest pin, call
  the script directly with `--tag <tag|tag@sha256:digest>`.
- `docker:dev*` — the development overlay (`docker-compose.yml` + `docker-compose.dev.yml`).

The word "prod" now appears only in `docker:prod`. The image stack is named after what it runs
(`docker-compose.images.yml`), so a compose file and a script can no longer be mistaken for one
another.

### Why Docker is essential for self-hosting

| Criterion                   | Benefit                                                                                                                                                                                                                                                                                          |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Dependency isolation**    | The backend needs Node 24 + pnpm 11 + Prisma 7 and the `argon2` native module; the frontend needs Node 24 at build time and Nginx at runtime; PostgreSQL 18 is required. Containers pin all of these, so a host OS with different runtimes (or none) can still run Peoplevate without conflicts. |
| **Environment consistency** | The same image builds identically on a laptop and a server. Because the backend runs ESM with `#prisma` subpath imports and a Prisma-generated client, "works on my machine" issues are eliminated — the container is the machine.                                                               |
| **Ease of scaling**         | The API is stateless (JWT auth, PostgreSQL for persistence), so scaling to a cluster later only requires running more backend replicas behind a load balancer. The Compose topology already separates concerns into independent services.                                                        |
| **Simplified updates**      | Upgrades are a rebuild-and-recreate (`docker compose up -d --build`). `prisma migrate deploy` runs in a one-shot `migrate` service before the backend starts, so the schema upgrades in lockstep with the code, and named volumes preserve data across recreation.                               |
| **Reproducible rollback**   | Old images can be tagged and re-pinned, enabling fast rollback to a previous version.                                                                                                                                                                                                            |
| **Operational tooling**     | Built-in health checks, restart policies, and log capture (`docker compose logs`) reduce the operational burden for a single-admin deployment.                                                                                                                                                   |

### Requirements

- Docker Engine 24+ with Docker Compose v2 (`docker compose`).
- A server with enough RAM for PostgreSQL + Node 24 (24.24.0, recommend 2 GB+).

### 1. Configure environment

```bash
cp .env.example .env
# edit .env — set POSTGRES_PASSWORD, JWT_SECRET, FIELD_ENCRYPTION_KEY (>= 32 chars)
```

### 2. Build and start

```bash
docker compose up -d --build
# or, from the repo scripts: pnpm docker:prod   (same build, foreground, Ctrl-C to stop)
```

This starts four services on an isolated bridge network:

| Service    | Image base                                | Purpose                                      |
| ---------- | ----------------------------------------- | -------------------------------------------- |
| `db`       | `postgres:18-alpine`                      | Persistent PostgreSQL data store             |
| `migrate`  | `node:24.24.0-alpine` (`tools` stage)     | One-shot `prisma migrate deploy`, then exits |
| `backend`  | `node:24.24.0-alpine` (`runtime` stage)   | Express 5 + Prisma 7 REST API                |
| `frontend` | `nginxinc/nginx-unprivileged:1.31-alpine` | Serves the React SPA and proxies `/api`      |

The app is then reachable at `http://<server-host>` (port `${APP_PORT}`, default `80`).

To run the same stack from the prebuilt images instead of building, skip this step and use
[docker-compose.images.yml](#11-published-container-images) — the services, volumes and
configuration are otherwise identical.

Hardening defaults in the images: the API runs as the unprivileged `app` user with its own
`uploads`/`logs` directories, and Nginx runs as UID 101 on port `8080` (the public port is mapped
by Compose). The three application services (`migrate`, `backend`, `frontend`) drop all Linux
capabilities and run with `no-new-privileges`; the API also runs with `init: true` so signals reach
the process it started. Container logs use the `json-file` driver capped at 10 MB × 3 files.

### 3. Verify

```bash
docker compose ps            # all services should show "healthy"
docker compose logs -f backend
curl http://localhost/healthz   # nginx liveness
curl http://localhost/health    # backend health (proxied)
```

### 4. Persistent data & volumes

| Volume               | Backs                             |
| -------------------- | --------------------------------- |
| `peoplevate-db-data` | PostgreSQL database files         |
| `peoplevate-uploads` | Uploaded documents (`UPLOAD_DIR`) |
| `peoplevate-logs`    | File logs such as `email.log`     |

Named volumes survive `docker compose down` and container recreation, so data is preserved
across updates.

### 5. Backups

Back up both volumes. The database is the critical one:

```bash
pnpm db:backup   # writes backups/peoplevate-<UTC timestamp>.sql
# or directly:
docker compose exec db pg_dump -U peoplevate peoplevate > backup_$(date +%F).sql
```

Restore (database must be empty):

```bash
docker compose exec -T db psql -U peoplevate peoplevate < backup.sql
```

For the `uploads` volume, back up its mount path:

```bash
docker run --rm -v peoplevate-uploads:/data -v "$PWD":/backup alpine tar czf /backup/uploads.tar.gz -C /data .
```

### 6. Upgrading

```bash
pnpm db:backup                # pre-migration dump (backups/peoplevate-<timestamp>.sql)
git pull                      # or point the build at the new tag
docker compose up -d --build  # rebuilds images and recreates containers
```

Migrations run automatically (`prisma migrate deploy`) in the one-shot `migrate` service
before the backend starts. Always take the pre-migration backup first: migrations are
forward-only, so the dump is what makes a rollback possible for non-additive schema changes.

Upgrading without a source tree is covered in
[Published container images](#11-published-container-images).

### 7. Tearing down

```bash
docker compose down       # stop containers, keep data volumes
docker compose down -v    # ALSO destroy data volumes (irreversible)
```

### 8. Production hardening

- Put a TLS-terminating reverse proxy (Nginx/Caddy) or `docker compose` port + TLS in front of
  the `frontend` service; never expose plain HTTP publicly.
- Set `CORS_ORIGIN` to your public origin.
- Rotate `JWT_SECRET`, `FIELD_ENCRYPTION_KEY`, and `POSTGRES_PASSWORD` after first install.
- Restrict the published DB/backend ports (they bind to `127.0.0.1` by default) or remove them.

---

## 11. Published Container Images

Every release tag (`vX.Y.Z`) publishes three images to GitHub Container Registry, so a host can run
Peoplevate without a checkout, a Node toolchain or a build step. The images are built from the same
Dockerfiles as [§10](#10-docker-deployment), scanned, signed, and attested (see
[§11.5](#115-verify-what-you-run)).

For this repository (`github.com/orbivort/peoplevate`) they are:

| Image                                  | Dockerfile stage      | Purpose                                               |
| -------------------------------------- | --------------------- | ----------------------------------------------------- |
| `ghcr.io/orbivort/peoplevate/backend`  | `apps/api`, `runtime` | Express 5 + Prisma 7 REST API (non-root, healthcheck) |
| `ghcr.io/orbivort/peoplevate/frontend` | `apps/web`, `web`     | Nginx-served SPA + `/api` and `/health` reverse proxy |
| `ghcr.io/orbivort/peoplevate/migrate`  | `apps/api`, `tools`   | One-shot `prisma migrate deploy`, then exits          |

The `migrate` image exists because the runtime image deliberately ships no Prisma CLI: without it a
published-image deployment could not apply schema migrations at all. It is idempotent, so re-running
it against an up-to-date schema is a no-op.

The registry path is `<registry>/<github.repository>/<image>`. On a fork, replace
`ghcr.io/orbivort/peoplevate` with your own namespace in the commands below.

### 11.1 Tags

| Tag                | Source                             | Use                                         |
| ------------------ | ---------------------------------- | ------------------------------------------- |
| `vX.Y.Z` / `X.Y.Z` | the release tag                    | production — **recommended**                |
| `X.Y`              | latest patch of that minor release | receiving patch fixes automatically         |
| `X`                | latest release of that major       | receiving minor upgrades automatically      |
| `sha-<7 chars>`    | a specific commit                  | debugging a build                           |
| `latest`           | the most recent stable release     | evaluation only — it moves on every release |

`latest` is a moving pointer, so production should pin `vX.Y.Z` and optionally the digest
(see [§11.5](#115-verify-what-you-run)). Prereleases (`vX.Y.Z-rc.1`, `-beta`, `-alpha`) publish
only their exact version tag and `sha-…` tag; they never move `latest`, `X` or `X.Y`. A manual
`workflow_dispatch` run from a branch builds the images for validation but does not push them.

### 11.2 Pulling

The images are publicly readable, so `docker compose pull` needs no credentials. For a private
mirror or an unpublished tag, authenticate first with a token that has `read:packages`:

```bash
echo "$GHCR_TOKEN" | docker login ghcr.io -u <github-user> --password-stdin
```

For an air-gapped host, export and import the three images on a connected machine:

```bash
for image in backend frontend migrate; do
  docker pull "ghcr.io/orbivort/peoplevate/$image:v2.0.0"
  docker save "ghcr.io/orbivort/peoplevate/$image:v2.0.0" -o "peoplevate-$image-v2.0.0.tar"
done
# on the target host
for image in backend frontend migrate; do
  docker load -i "peoplevate-$image-v2.0.0.tar"
done
```

`docker save` preserves the repository name, so the Compose file resolves the loaded images as-is.

### 11.3 Running

[`docker-compose.images.yml`](../docker-compose.images.yml) is the same stack as
[`docker-compose.yml`](../docker-compose.yml) with the `build:` blocks replaced by the published
images. It reads the same root `.env` (only the registry prefix, no image tag). The image tag is
derived automatically from the root `package.json` version (`2.1.2` -> `v2.1.2`) by
`scripts/docker-images.sh`: the release flow bumps `package.json` and verifies it matches the git
tag before publishing, and images are published under that exact `vX.Y.Z` tag, so the derived tag
cannot drift from the release. There is no `latest` fallback, and an invalid or missing package
version fails closed.

```bash
# .env
PEOPLEVATE_IMAGE_REGISTRY=ghcr.io/orbivort/peoplevate
```

```bash
pnpm docker:images:pull        # sh scripts/docker-images.sh pull
pnpm docker:images:up          # sh scripts/docker-images.sh up -d
pnpm docker:images:ps          # db/backend/frontend healthy, migrate exited 0
pnpm docker:images:logs        # sh scripts/docker-images.sh logs -f backend
```

Use `scripts/docker-images.sh` directly when you need a Compose flag the root scripts do not pass:
`sh scripts/docker-images.sh logs -f backend`. Do not run `docker compose -f docker-compose.images.yml`
directly: compose requires the internal `PEOPLEVATE_IMAGE_TAG` variable and fails closed without the
wrapper. An existing `.env` may still contain an old `PEOPLEVATE_IMAGE_TAG` line from earlier
versions; the wrapper overrides it with the package.json-derived tag, and the line can be deleted.

Volumes and container names are identical to the source-build stack (`peoplevate-db-data`,
`peoplevate-uploads`, `peoplevate-logs`), so you can stop one stack and start the other without
losing data — but not run both at once, because the container names collide.

The `migrate` service runs before `backend` and the backend waits for it to exit successfully, so a
failed migration stops the deployment instead of serving traffic against an outdated schema:

```bash
sh scripts/docker-images.sh logs migrate
```

#### Frontend settings

The published frontend image is configurable at deploy time; nothing needs rebuilding.

| Variable                     | Default        | Purpose                                                               |
| ---------------------------- | -------------- | --------------------------------------------------------------------- |
| `API_UPSTREAM`               | `backend:4000` | Host and port Nginx proxies `/api` and `/health` to (plain HTTP)      |
| `NGINX_CLIENT_MAX_BODY_SIZE` | `32m`          | Request-body ceiling; **must stay above** `MAX_FILE_SIZE_MB` (25 MB)  |
| `NGINX_RESOLVER`             | `127.0.0.11`   | DNS used to resolve `API_UPSTREAM` per request; change outside Docker |

Nginx resolves `API_UPSTREAM` on every request rather than once at startup. Two consequences matter
operationally: the frontend starts (and stays healthy) even while the API is down, and recreating
the backend container does not leave the frontend pinned to a stale container IP (which would
otherwise answer `502` until the frontend was restarted too).

If the API runs under a different Compose service name, or outside this stack entirely, set
`API_UPSTREAM` accordingly — for example `API_UPSTREAM=api.internal:8080`. TLS between the frontend
and the API is not supported by the bundled config; keep the hop on the private network and
terminate TLS at the edge (see [§6](#6-reverse-proxy-recommended)).

### 11.4 Upgrading and rolling back

To move to a new release, update the deployment files (checkout/pull the new release tag, which
updates `package.json`), then pull and recreate. The wrapper reads the new `package.json` version
and uses the matching `vX.Y.Z` image tag automatically:

```bash
# 1. Back up first (see §10.5)
COMPOSE_FILE=docker-compose.images.yml pnpm db:backup

# 2. Update package.json / docker-compose.images.yml to the new release tag (e.g. git pull)

# 3. Pull and start the new release
pnpm docker:images:pull
pnpm docker:images:up
```

To run a specific tag that is not the local `package.json` version (for example a rollback, or
recreating the previous deployment before the files are reverted), pass `--tag` explicitly:

```bash
sh scripts/docker-images.sh --tag v2.1.0 pull
sh scripts/docker-images.sh --tag v2.1.0 up -d
```

Either way the `migrate` service runs the target release's migrations before the new backend starts.

Rolling back the images is the same flow with the previous tag (`--tag v2.1.0`). Be aware that
**migrations are forward-only**: `prisma migrate deploy` never reverts a schema change, so an older
image may not run against a schema a newer release already migrated. A rollback is safe for
additive changes, and otherwise requires restoring the matching database backup. Test the rollback
path on a copy of the database before you need it.

### 11.5 Verify what you run

Pin the exact bytes, not just the tag:

```bash
docker buildx imagetools inspect ghcr.io/orbivort/peoplevate/backend:v2.0.0 --format '{{.Manifest.Digest}}'
# pin with the wrapper: --tag v2.0.0@sha256:<digest>
sh scripts/docker-images.sh --tag v2.0.0@sha256:<digest> pull
sh scripts/docker-images.sh --tag v2.0.0@sha256:<digest> up -d
```

Every image is scanned before it is signed: the Release workflow pulls each published tag, scans it
with Trivy for **CRITICAL vulnerabilities that have a published fix**, and only signs the digests that
passed. A failing scan fails the run, so the image stays unsigned and no GitHub Release is created
(the tags still exist in GHCR — re-dispatching `release.yml` for the tag republishes them with fixed
digests). Signing is therefore a claim that the image was scanned as well as built.

Two repository variables control the gate, both optional:

| Variable          | Default                | Effect                                                                                                                          |
| ----------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `TRIVY_IMAGE`     | `aquasec/trivy:latest` | Pins the scanner (use when scan reproducibility matters more than coverage)                                                     |
| `SKIP_IMAGE_SCAN` | unset                  | `true` skips both the scan and signing for an urgent fix — record why in the release PR; the published images are then unsigned |

The scan and the signature cover the exact same immutable `tag@sha256:<digest>` reference:
the workflow resolves the digests once, pulls and scans those digests, and signs those same
digests. Every release also runs the CI checks (`pnpm run ci`) against the tagged commit
before any image is built or pushed.

Each digest is signed keylessly with cosign and carries a signed build provenance attestation
(`mode=max`) plus an SBOM. Verify the signature against the workflow identity that is allowed to
publish:

```bash
cosign verify ghcr.io/orbivort/peoplevate/backend:v2.0.0 \
  --certificate-identity-regexp '^https://github\.com/orbivort/peoplevate/\.github/workflows/release\.yml@refs/tags/v' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

Read the attestations to see which commit and workflow produced the image, and inspect the SBOM:

```bash
docker buildx imagetools inspect ghcr.io/orbivort/peoplevate/backend:v2.0.0 --format '{{json .Provenance}}'
cosign download attestation ghcr.io/orbivort/peoplevate/backend:v2.0.0 --predicate-type https://spdx.dev/Document
```

Rescan the artefact you are about to run (the release gate used the same scanner, but your database
may be newer than the one the tag was scanned against):

```bash
trivy image ghcr.io/orbivort/peoplevate/backend:v2.0.0   # or: docker scout cves <image>
```

Nothing prevents you from running an unsigned or unverified image; the checks above are what turns
"the tag looks right" into "this is the artefact CI built, scanned and signed from that commit".

### 11.6 Known limitations

- **Platform:** the images are published for `linux/amd64` only. On Apple Silicon or an ARM server
  they run under emulation — functional, but slower, and the `argon2` login hashing is noticeably
  affected. A native `linux/arm64` build is a follow-up, not a current guarantee.
- **Base-image freshness:** base images are pinned by tag (`node:24.24.0-alpine`,
  `nginxinc/nginx-unprivileged:1.31-alpine`), not by digest, so a patch release of the base image
  changes the bytes a rebuild produces. Dependabot tracks the Docker ecosystem
  (`.github/dependabot.yml`); rebuild and re-release to pick up base-image CVE fixes.
- **Content-Security-Policy:** the bundled Nginx config sends baseline security headers
  (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) but no CSP,
  because the SPA relies on inline style attributes. Add a tested CSP at your edge proxy if your
  policy requires one.
- **Upload size:** document uploads pass through Nginx, so `NGINX_CLIENT_MAX_BODY_SIZE` (default
  `32m`) must stay above `MAX_FILE_SIZE_MB` (default `25`). Raising the API limit alone produces
  `413` responses from the frontend before the request reaches the backend.

---

## 12. Static Demo (Cloudflare Pages)

The public demo is a static, mock-mode build of the frontend — no API and no database. It is
deployed by [`.github/workflows/deploy-pages.yml`](../.github/workflows/deploy-pages.yml)
on every push to `main`.

GitHub Actions builds the artifact and uploads it, instead of Cloudflare's build image, because the
monorepo pins Node `24.24.0` and pnpm `11.29.2`: `pnpm-workspace.yaml` sets `engineStrict: true`,
and `allowBuilds` is a pnpm 11-only key. The Pages build image defaults to Node 22 / pnpm 10, where
`pnpm install` fails before the build starts.

One-time setup:

1. Create the Pages project `peoplevate` with `main` as its production branch.
2. Add the repository secret `CLOUDFLARE_API_TOKEN` with `Pages:Edit` on the account.
3. Add the repository variable `CLOUDFLARE_ACCOUNT_ID`.

Build contract (asserted by the workflow, so a regression fails the deploy):

| Requirement                         | Why                                                                 |
| ----------------------------------- | ------------------------------------------------------------------- |
| `VITE_USE_MOCK=true`                | The app runs entirely from the in-memory MSW store.                 |
| `VITE_BASE_PATH=/`                  | Pages serves the project at the origin root.                        |
| `dist/_headers` present             | Security and cache headers; authored in `apps/web/public/_headers`. |
| **no** `dist/404.html`              | A root `404.html` disables Pages' built-in SPA fallback.            |
| `dist/mockServiceWorker.js` present | The worker must ship or mock mode cannot intercept requests.        |

Mock data lives in memory: edits are visible until the page is reloaded, which restores the seeded
state. Custom domains are added under the Pages project (Pages → Custom domains) without rebuilding,
as long as the app stays at the domain root. A custom domain requires DNS on Cloudflare for an apex
name; external DNS can only point a `CNAME` at `<project>.pages.dev`.

---

## Related Documentation

- [Usage Guide](./usage-guide.md) — how users interact with the system.
- [Roles & Permissions](./roles-permissions.md) — access control.
- [API Overview](./api-overview.md) — REST API endpoints.
- [Security policy](../SECURITY.md) — reporting vulnerabilities.
- [Contributing](../CONTRIBUTING.md) — development setup.
