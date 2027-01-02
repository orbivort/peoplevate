# Changelog

All notable changes to the **Peoplevate** project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [2.2.0] - 2027-01-02

### Added

- **OIDC single sign-on via Keycloak** — optional and off by default; when
  enabled, `/login` shows **Sign in with Keycloak** alongside the email/password
  form, which stays available. Uses the authorization-code flow with PKCE S256,
  state/nonce checks and an encrypted single-use transaction cookie. Existing
  accounts are linked only by a verified email (or an existing issuer/subject
  binding) and `PENDING_SETUP` accounts are activated; accounts are never
  auto-provisioned. Optional Keycloak group-to-role mapping uses
  `ADMIN > HR_MANAGER > MANAGER > EMPLOYEE` precedence and keeps the local role
  when no mapped group matches. Startup validates the OIDC settings, requires
  HTTPS and same-origin redirects in production, and restricts discovery and
  provider endpoints to the configured issuer's origin.
- **SSO sessions and sign-out** — OIDC sessions reuse the local rotating
  refresh-token model. The provider refresh token is stored encrypted and
  revalidated on each local refresh; provider rejection revokes the local
  session family with `401 OIDC_SESSION_EXPIRED`. Sign-out clears the local
  refresh cookie and redirects to the provider's end-session endpoint. There is
  no back-channel logout, so an access token can remain valid for up to
  15 minutes after a provider-side change.
- **n8n employee-directory integration** — a fixed read-only API at
  `/api/integrations/n8n/employees` and
  `/api/integrations/n8n/employees/:employeeId`. Returns only internal employee
  ID and number, first/last name, job role, department and employment status;
  supports exact-match filters by employee number, department, job role and
  status with pagination. Contact details, demographics, government IDs,
  financial data and account data are never selected or returned.
- **n8n credentials and access controls** — active Admins issue, list and
  revoke expiring credentials through `/api/n8n-credentials`. The raw key is
  shown once; only its SHA-256 hash and display prefix are stored, with a
  90-day default and 365-day maximum expiry. Credentials can call only the n8n
  read routes, and human tokens cannot call them. Reads are rate-limited per
  credential (60 requests/minute) in addition to the baseline per-IP limit,
  responses set `Cache-Control: no-store`, and every successful read plus
  credential issuance and revocation is audited without keys, hashes, labels or
  filter values.
- **Pre-migration database backup command** — `pnpm db:backup` writes
  `backups/peoplevate-<UTC timestamp>.sql` from either the source-build or
  published-image stack; the upgrade guides now take a backup before applying
  migrations.

### Changed

- **Toolchain** — Node.js `24.24.0` and pnpm `11.29.2` across engines, `.nvmrc`,
  CI, Docker base images and deployment docs.
- **Release pipeline hardening** — the Release workflow runs the CI checks
  against the tagged commit before building or pushing images; releases are
  serialized instead of cancelled mid-publish; prerelease tags no longer move
  `latest`, `X` or `X.Y`; branch `workflow_dispatch` runs build without
  pushing; scans and signatures cover the same immutable digest; and
  `SKIP_IMAGE_SCAN=true` skips signing as well, so images are never signed
  unscanned.
- **Deployment configuration hardening** — Compose requires an explicit
  `POSTGRES_PASSWORD`, the one-shot `migrate` service no longer receives
  application secrets, and the published-image tag is derived from the root
  `package.json` version by `scripts/docker-images.sh` instead of a manual
  `.env` entry. `--tag` remains for rollback and digest pinning, and direct
  `docker compose -f docker-compose.images.yml` fails closed without the
  wrapper.
- **CI Docker smoke test** — CI boots the production Compose stack, verifies
  the migration job exits successfully, and polls `/healthz`, `/health` and the
  SPA through the frontend; the published-image Compose configuration is
  validated through the tag-deriving wrapper.
- **Documentation** — added the
  [n8n integration guide](./docs/n8n-integration.md) and expanded the
  deployment, API, architecture, roles and usage guides for OIDC and n8n.

### Security

- **Production startup rejects example credentials** —
  `NODE_ENV=production` refuses the template placeholder `JWT_SECRET` and
  `FIELD_ENCRYPTION_KEY` values and the default development database password
  (`peoplevate`), so an unedited `.env.example` cannot start production with
  known credentials.
- **Release metadata input validation** — release version inputs are restricted
  to a strict SemVer character set and passed to verification through an
  environment variable rather than shell interpolation, removing a
  command-injection vector in the privileged Publish Release workflow.

---

## [2.1.2] - 2026-12-31

### Security

- Remediate **11** dependency vulnerabilities (**1 high**, **7 moderate**,
  **3 low**):
  - `js-yaml` 4.3.2 → 4.3.3 — fixes uncontrolled resource consumption in the
    latest 4.x release
    ([GHSA-2xrw-5p2q-h55j](https://github.com/advisories/GHSA-2xrw-5p2q-h55j)). It
    is pulled by `stylelint > cosmiconfig`, which declares `^4.1.0`, so the fix
    stays inside the declared range and is pinned by a pnpm override
  - `minimatch` 11.0.10 → 11.0.31 — fixes superlinear compile time in `mergeRows`
    via repeated `#mergeKeys` recomputation
    ([GHSA-p9q2-3w37-w9wr](https://github.com/advisories/GHSA-p9q2-3w37-w9wr)), a
    DFA cache eviction bypass that retains excessive memory
    ([GHSA-69rp-mmxg-f33g](https://github.com/advisories/GHSA-69rp-mmxg-f33g)), a
    cache weight that ignores `optimizationLevel:2` expansion
    ([GHSA-x3pc-7mcg-p4r2](https://github.com/advisories/GHSA-x3pc-7mcg-p4r2)), and
    cache-poisoning issues in `optionsKey()`
    ([GHSA-49wm-jrhm-7jr8](https://github.com/advisories/GHSA-49wm-jrhm-7jr8)) and
    `defaults()`
    ([GHSA-2mvf-44v5-7m6v](https://github.com/advisories/GHSA-2mvf-44v5-7m6v)). Every
    consumer declares `^11.0.x`, so the fix stays inside the declared ranges and is
    pinned by a pnpm override. `brace-expansion` moves 5.0.12 → 5.1.6 to satisfy
    the new `^5.1.6` requirement
  - `@isaacs/nonrecursive-glob-match` 1.1.x → 1.1.14 — fixes the DFA cache
    eviction bypass above
    ([GHSA-69rp-mmxg-f33g](https://github.com/advisories/GHSA-69rp-mmxg-f33g)). It is
    pulled by `minimatch`, which declares `^1.1.14`, so the fix stays inside the
    declared range and is pinned by a pnpm override
  - `glob` 14.0.7 → 15.0.20 — fixes an absolute `ignore` pattern silently bypassed
    when the `root` path contains a literal backslash on POSIX
    ([GHSA-c2rc-mfgr-7g6v](https://github.com/advisories/GHSA-c2rc-mfgr-7g6v)), an
    incomplete fix for that issue when the root has braces and
    `windowsPathsNoEscape` is set
    ([GHSA-hp5p-9wvv-f553](https://github.com/advisories/GHSA-hp5p-9wvv-f553)), an
    `includeChildMatches:false` ignore pattern built from an unescaped directory
    name leaking children and suppressing siblings
    ([GHSA-ph72-6qx5-m2gq](https://github.com/advisories/GHSA-ph72-6qx5-m2gq)), and a
    `childrenIgnored()` bypass for literal path prefixes
    ([GHSA-w4g8-mp59-hhc3](https://github.com/advisories/GHSA-w4g8-mp59-hhc3)).
    `glob` is pulled by `rimraf`, so `rimraf` moves 6.1.6 → 6.1.7 (which declares
    `^15.0.19`) and the patched `glob` stays inside the declared range

---

## [2.1.1] - 2026-12-23

### Security

- Remediate **2** dependency vulnerabilities (**1 high**, **1 moderate**):
  - `mysql2` 3.24.3 → 3.25.0 — fixes SQL injection under the server's
    `NO_BACKSLASH_ESCAPES` SQL mode
    ([GHSA-f763-mv98-7rv9](https://github.com/advisories/GHSA-f763-mv98-7rv9)).
    It is pulled by the Prisma CLI, which pins `3.15.3` exactly; 3.24.7 was only
    published as canaries, so the override moves to the earliest stable patched
    release. Peoplevate uses PostgreSQL only, so `mysql2` is never loaded at
    runtime
  - `semver` 7.8.5 → 7.8.6 — fixes a regular expression denial of service in range
    parsing ([GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6)).
    It is pulled by `jsonwebtoken`, `@typescript-eslint/typescript-estree` and
    `is-bun-module`; the override is scoped to `^7.0.0` so Babel's `^6.3.1`
    dependency stays on its declared major

---

## [2.1.0] - 2026-12-08

### Added

- **Published-image deployment** — `docker-compose.images.yml` runs the released
  `backend`, `frontend` and `migrate` images with the same services, volumes and
  configuration as the source build; `docker:images:pull|up|down|logs` wrap it.
  `docker:prod` keeps building the stack from the checkout.
- **Migration image** — every release publishes the `migrate` (`tools`) image, so
  a host without a checkout can apply schema migrations; the runtime image still
  ships no Prisma CLI.
- **Published-image verification** — releases now attach build provenance and an
  SBOM, publish a `vX.Y.Z` tag alongside the SemVer tags, and are documented in
  `docs/deployment.md` §11.
- **Trivy scan gate** — the Release workflow scans each published image for
  CRITICAL vulnerabilities with an available fix and signs only what passed;
  `TRIVY_IMAGE` pins the scanner, `SKIP_IMAGE_SCAN` is the documented bypass.

### Changed

- **Container hardening** — `migrate`, `backend` and `frontend` drop all Linux
  capabilities, run with `no-new-privileges`, and the API runs with `init` and a
  15 s stop grace period.
- **Graceful shutdown** — the API image `exec`s `tsx`, so `docker stop` reaches
  the shutdown handler instead of being swallowed by a shell.
- **Nginx config is a template** — the SPA shell is `no-cache`, hashed assets
  stay `immutable`, `server_tokens` is off, and baseline security headers
  (`nosniff`, `SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`) are sent.
- **Runtime upstream resolution** — Nginx resolves the API per request, so
  recreating the backend no longer leaves the frontend pinned to a stale IP.
- **CI** — the `migrate` target is built and the published-image Compose file is
  validated, so drift is caught before a release.
- **Build version placement** — the web app no longer rewrites the page `<title>`
  to `Peoplevate v<version>`; the title stays descriptive and the version is
  shown as chrome in the sidebar footer (hidden on the collapsed rail). Keeps the
  tab readable per page and stops advertising the exact version to anonymous
  visitors, consistent with `server_tokens off`.

---

## [2.0.0] - 2026-12-07

### Breaking Changes

- **Workspace paths renamed** — `packages/backend` → `apps/api`,
  `packages/frontend` → `apps/web`, `packages/e2e` → `apps/e2e`, with package
  names `@peoplevate/backend` → `@peoplevate/api` and `@peoplevate/frontend` →
  `@peoplevate/web`. Local scripts, IDE tasks, CI filters and docs using the old
  paths must be updated; published image tags (`backend`, `frontend`) are unchanged.
- **Environment** — the per-package `.env` templates are removed; the API, web
  build, tests, E2E and Compose all read one root `.env`. Existing
  `apps/api/.env` files are ignored, and test runs map `TEST_DATABASE_URL` onto
  `DATABASE_URL`.
- **Prisma client output** — the client generates into `apps/api/generated` (now
  gitignored), so `pnpm db:generate` is required after pulling; `pnpm build` emits
  `dist/src/index.js` instead of `dist/index.js`.
- **Production deployment** — the web container listens on `8080` (unprivileged
  nginx) and Compose maps `APP_PORT` → `8080`; external proxies and health checks
  aimed at port 80 need updating. Migrations run from a one-shot `migrate`
  service, and the runtime API image no longer ships the Prisma CLI, so
  `prisma migrate deploy` cannot be run inside the backend container.

### Added

- **Shared contracts package** — `@peoplevate/contracts` owns the role list, wire
  enums and pagination types for both apps, with an API parity test against the
  Prisma enums; `@peoplevate/tsconfig` shares the strict compiler options.
- **Docker dev stack** — `docker-compose.dev.yml` adds bind-mounted hot reload,
  Mailpit for captured email, and one-shot migrate/seed services behind a profile.
- **Containerized dev database** — PostgreSQL runs through `docker-compose.db.yml`;
  `pnpm dev` waits for it and prepares the schema via the new `db:prepare` script.

### Changed

- **BREAKING: monorepo layout** — deployables now live in `apps/{api,web,e2e}` and
  config packages in `packages/*`; ESLint enforces `apps → packages` imports only
  and a structure check rejects manifests that depend on an app.
- **BREAKING: single root `.env`** — one `cp .env.example .env` serves the API,
  web build, tests, E2E and Compose; the per-package env templates were removed.
- **BREAKING: leaner API image** — migrations run from a dedicated `tools` stage,
  so the runtime image no longer carries the Prisma CLI/Studio, TypeScript or pnpm.
- **Login page** — recentred composition with the brand lockup inside the form
  column and a tighter field layout.
- **Responsive pages** — attendance, audit log, dashboard, employees, performance
  and profile screens reflow on small viewports instead of overflowing.

## [1.1.4] - 2026-12-05

### Security

- Remediate **8** dependency vulnerabilities (**1 critical**, **3 high**,
  **4 moderate**):
  - `cross-spawn` 7.0.6 → 7.1.2 — fixes three Windows command-injection issues:
    command injection when spawning batch files
    ([GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)),
    argument injection via backslashes before a double quote
    ([GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh)), and
    command injection when the command is not a plain program name or path
    ([GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f)). It is
    pulled by `cross-env`, `eslint` and the Prisma CLI's `foreground-child`, all of
    which declare `^7.0.6`, so the fix stays inside the declared range and is pinned
    by a pnpm override
  - `minimatch` 11.0.4 → 11.0.10 — fixes quadratic compile time for long wildcard
    patterns ([GHSA-cf2h-pxjq-68xw](https://github.com/advisories/GHSA-cf2h-pxjq-68xw)),
    an `escape()` output that matches more or less than the literal input
    ([GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4)), and a
    global pattern cache that retains large expansions and enables memory exhaustion
    ([GHSA-hqmv-qgp3-jx75](https://github.com/advisories/GHSA-hqmv-qgp3-jx75)). It is
    pulled by `eslint`, `@eslint/config-array`,
    `@typescript-eslint/typescript-estree` and `rimraf > glob`, all of which declare
    `^11.0.x`, so the fix stays inside the declared ranges and is pinned by a pnpm
    override
  - `glob` 14.0.3 → 14.0.7 — fixes `ignore` patterns that lack the `braceExpandMax`
    limit applied to `pattern`
    ([GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c)) and an
    absolute `ignore` pattern that is silently bypassed when the `root`/`cwd` path
    contains braces
    ([GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g)). It is
    pulled by `rimraf`, which declares `^14.0.3`, so the fix stays inside the declared
    range and is pinned by a pnpm override

## [1.1.3] - 2026-11-24

### Security

- `effect` 3.20.0 → 3.22.5 — fixes a regular expression denial of service in the
  compiled regex of `Schema.TemplateLiteral`
  ([GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw)). It is
  pulled by the Prisma CLI through `@prisma/config`, which pins `3.20.0` exactly, so
  the override is the only way to pick up the patch; the dependency is only used to
  parse the Prisma config file and is never loaded by the API at runtime
- Remove personal data and incident details from application logs (8 of 9 CodeQL
  `js/clear-text-logging` alerts). Breach escalation notices now cite the breach id
  instead of the free-text title, and DPO escalation notices no longer echo
  `DPO_CONTACT_EMAIL`; failed-login and bulk-download anomaly notices cite the persisted
  alert id instead of the raw IP address / user id, which remain available on the alert
  record for triage. The `re-encrypt-data` and `migrate-encrypt-files` scripts log the
  document id plus an error message rather than the raw error object (which can carry
  connection strings or query fragments) and the storage path. The ninth alert
  (`src/index.ts`, startup notice exposing only `PORT` and `NODE_ENV`) contains no
  sensitive data and is dismissed as a false positive

## [1.1.2] - 2026-11-03

### Security

- Remediate **20** dependency vulnerabilities (**6 high**, **12 moderate**, **2 low**):
  - `multer` 2.4.0 → 2.5.0 — fixes a denial of service via a pending asynchronous
    `fileFilter` that outlives request teardown
    ([GHSA-q7qp-rjg7-q26m](https://github.com/advisories/GHSA-q7qp-rjg7-q26m))
  - `body-parser` 2.3.0 → 2.4.0 — fixes a denial of service via trailing bytes after a
    compressed request body
    ([GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828)). It is
    pulled by `express` and by `express-rate-limit` through its own `express` copy, both
    of which declare `^2.3.0`, so the fix stays inside the declared range and is pinned by
    a pnpm override
  - `undici` 8.10.2 → 8.12.3 — fixes four high-severity issues: denial of service via an
    unhandled error on excessive `Content-Encoding` headers
    ([GHSA-xjj6-f33q-929c](https://github.com/advisories/GHSA-xjj6-f33q-929c)),
    cache poisoning and cross-user disclosure via cross-origin redirects
    ([GHSA-4w7w-5xrc-9h26](https://github.com/advisories/GHSA-4w7w-5xrc-9h26)), a TLS
    certificate validation bypass via dropped `tls` options in `Agent`
    ([GHSA-2m5v-pch6-74hx](https://github.com/advisories/GHSA-2m5v-pch6-74hx)), and
    denial of service via TLS 1.2 certificate-changing renegotiation
    ([GHSA-qrxm-fqhp-jwvm](https://github.com/advisories/GHSA-qrxm-fqhp-jwvm)); and four
    moderate issues: unbounded memory in the `EventSource` parser
    ([GHSA-4qv8-2p9j-2685](https://github.com/advisories/GHSA-4qv8-2p9j-2685)), a
    Subresource Integrity bypass via non-lowercase algorithm tokens
    ([GHSA-f72v-6w45-q472](https://github.com/advisories/GHSA-f72v-6w45-q472)), unbounded
    automatic PONG buffering in the WebSocket client
    ([GHSA-9fm3-97px-rjf6](https://github.com/advisories/GHSA-9fm3-97px-rjf6)), and an
    unhandled exception in the decompressor interceptor
    ([GHSA-55wc-3pg8-jfw6](https://github.com/advisories/GHSA-55wc-3pg8-jfw6)). It is
    pulled by `jsdom` (the vitest DOM environment), which declares `^8.12.1`, and is
    pinned by a pnpm override
  - `qs` 6.16.0 → 6.17.1 — fixes an uncaught `TypeError` that can crash the process when
    `qs.stringify()` is used with `arrayFormat: 'comma'` and an array element carries a
    non-callable own `toString`
    ([GHSA-6pq8-jhm2-2vcw](https://github.com/advisories/GHSA-6pq8-jhm2-2vcw)). It is
    pulled by `express`, `body-parser` and supertest's `superagent`; `express` declares
    `^6.16.0` and `body-parser` declares `^6.16.1`, so the fix stays inside both declared
    ranges and is pinned by a pnpm override
  - `fast-uri` 3.1.8 → 3.1.9 — fixes URI scheme spoofing via percent-encoded scheme
    decoding ([GHSA-w74x-v6f9-j3xg](https://github.com/advisories/GHSA-w74x-v6f9-j3xg)),
    host confusion via unchecked WHATWG host canonicalization
    ([GHSA-wjr9-j795-jxcr](https://github.com/advisories/GHSA-wjr9-j795-jxcr)), improper
    path equivalence in relative reference normalization
    ([GHSA-xhq7-xmqj-769h](https://github.com/advisories/GHSA-xhq7-xmqj-769h)), and scheme
    injection via an unescaped first-segment colon in suffix references
    ([GHSA-333x-w4r6-6crp](https://github.com/advisories/GHSA-333x-w4r6-6crp)). It is
    pulled by `ajv` through the Prisma CLI and stylelint toolchains, and 3.1.9 is the
    newest release inside `ajv`'s declared `^3.0.1` range
  - `ip-address` 10.7.2 → 10.7.5 — fixes an `Address6` zone-identifier match that runs in
    quadratic time ahead of its length limit, allowing a single long string to stall the
    process ([GHSA-rxp7-6hxx-x8q5](https://github.com/advisories/GHSA-rxp7-6hxx-x8q5)). It
    is pulled by `express-rate-limit`, which declares `^10.2.0`, and is pinned by a pnpm
    override
  - `vitest` / `@vitest/coverage-v8` 4.1.11 → 4.1.12 — fixes code injection via
    unauthenticated manual mock registration
    ([GHSA-qxg6-89mg-rqv8](https://github.com/advisories/GHSA-qxg6-89mg-rqv8)) and a
    Windows backslash traversal that bypasses the `@vitest/mocker` redirect allowlist
    ([GHSA-xp26-3454-mjgp](https://github.com/advisories/GHSA-xp26-3454-mjgp)). `vitest`
    pins `@vitest/mocker` to its own version, so the catalog bump covers both
  - `minimatch` 10.2.6 → 11.0.4 — fixes a denial of service via `globparts`
    amplification
    ([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249)). No
    backport exists below 11.0.1, so the pnpm override crosses the 10.x → 11.x boundary
    even though eslint declares `^10.2.5`; v11 keeps the `Minimatch` class and options API
    used by the eslint, `@typescript-eslint/typescript-estree` and `rimraf > glob`
    toolchains
  - `glob` 13.0.6 → 14.0.3 — fixes an `AbortSignal` cancellation bypass that allows
    filesystem traversal to continue after a timeout
    ([GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)). No 13.x
    patch exists, so `rimraf`'s `^13.0.3` range is overridden; `rimraf` only uses the
    stable `glob` / `globSync` exports

## [1.1.1] - 2026-09-30

### Security

- Remediate **22** dependency vulnerabilities (**6 high**, **13 moderate**, **3 low**):
  - `nodemailer` 9.1.1 → 10.0.12 — fixes a quadratic-time `addressparser` free-text
    fallback that allows remote denial of service
    ([GHSA-v53p-9fqp-m79j](https://github.com/advisories/GHSA-v53p-9fqp-m79j)), a
    process-global DNS cache that reuses the TLS `servername` across transports and so
    enables cross-tenant SMTP credential disclosure
    ([GHSA-6vj9-mwq6-2f5v](https://github.com/advisories/GHSA-6vj9-mwq6-2f5v)), nested
    structured recipient arrays that bypass the parser depth limit and exhaust the stack
    ([GHSA-8vvx-rff5-p5rq](https://github.com/advisories/GHSA-8vvx-rff5-p5rq)), and a
    quoted local-part that can produce a malformed envelope recipient through RFC 5322
    comment parsing
    ([GHSA-g57g-f23g-4646](https://github.com/advisories/GHSA-g57g-f23g-4646))
  - `multer` 2.3.0 → 2.4.0 — fixes a denial of service via orphaned disk writes on
    aborted uploads
    ([GHSA-3pph-fpjx-jg34](https://github.com/advisories/GHSA-3pph-fpjx-jg34))
  - `undici` 8.10.0 → 8.10.2 — fixes three high-severity issues: a denial of service via
    an unrequested WebSocket subprotocol
    ([GHSA-rfgv-xxqx-mfg5](https://github.com/advisories/GHSA-rfgv-xxqx-mfg5)), a TLS
    certificate validation bypass via dropped connect options in `BalancedPool`
    ([GHSA-w293-vg96-wgc3](https://github.com/advisories/GHSA-w293-vg96-wgc3)), and
    cross-origin cache poisoning via missing origin isolation in interceptors
    ([GHSA-vp8m-p9jh-q5pm](https://github.com/advisories/GHSA-vp8m-p9jh-q5pm)); five
    moderate issues: denial of service via an unhandled error in WebSocket
    `permessage-deflate` decompression
    ([GHSA-3wwx-pv8p-q78v](https://github.com/advisories/GHSA-3wwx-pv8p-q78v)), via an
    orphaned `RetryHandler` response body
    ([GHSA-pmjh-fq2x-6v4x](https://github.com/advisories/GHSA-pmjh-fq2x-6v4x)), and via
    unbounded decompression of compressed responses
    ([GHSA-3xpg-4rpp-hhhm](https://github.com/advisories/GHSA-3xpg-4rpp-hhhm)),
    cross-user cookie disclosure via `Set-Cookie` caching in shared caches
    ([GHSA-2jfj-6hjv-fm6j](https://github.com/advisories/GHSA-2jfj-6hjv-fm6j)), and
    denial of service via an unclean `WebSocketStream` close
    ([GHSA-rx4f-c7p8-82vq](https://github.com/advisories/GHSA-rx4f-c7p8-82vq)); and three
    low-severity issues: downstream response splitting via the retry interceptor
    ([GHSA-r53p-7pc4-xj5r](https://github.com/advisories/GHSA-r53p-7pc4-xj5r)), response
    truncation via oversized chunked responses in the dump interceptor
    ([GHSA-2gqq-gqf2-x968](https://github.com/advisories/GHSA-2gqq-gqf2-x968)), and
    caching/replay of unsafe HTTP method responses
    ([GHSA-8436-99hf-9mmv](https://github.com/advisories/GHSA-8436-99hf-9mmv)). It is
    pulled by `jsdom` (the vitest DOM environment), which declares `^8.9.0`, and is pinned
    by a pnpm override
  - `brace-expansion` 5.0.9 → 5.0.12 — fixes two stack-exhaustion denial-of-service issues
    via uncontrolled recursion
    ([GHSA-qhr7-859c-m2p7](https://github.com/advisories/GHSA-qhr7-859c-m2p7),
    [GHSA-6j4f-fj2g-mc7p](https://github.com/advisories/GHSA-6j4f-fj2g-mc7p)) and a
    quadratic-time CPU denial of service in the `{a},b}` rewrite
    ([GHSA-q2hr-2g5m-vwhr](https://github.com/advisories/GHSA-q2hr-2g5m-vwhr)). It is
    pulled by `minimatch` through the eslint and `rimraf > glob` toolchains and is pinned
    by a pnpm override
  - `fast-uri` 3.1.7 → 3.1.8 — fixes inconsistent host-case normalization via
    percent-encoded octets
    ([GHSA-hrr3-gc8f-f4qj](https://github.com/advisories/GHSA-hrr3-gc8f-f4qj)). It is
    pulled by `ajv` through the Prisma CLI and stylelint toolchains and is pinned by a pnpm
    override
  - `ip-address` 10.7.0 → 10.7.2 — fixes an allow-list bypass where `isInSubnet()` /
    `isHostInSubnet()` compare addresses of different families as if they shared an
    address space
    ([GHSA-j6r3-76f7-8jcv](https://github.com/advisories/GHSA-j6r3-76f7-8jcv)) and an
    unbounded parse diagnostic that can stall or crash the process
    ([GHSA-h3mg-xc3c-68pw](https://github.com/advisories/GHSA-h3mg-xc3c-68pw)). It is
    pulled by `express-rate-limit`, which declares `^10.2.0`, and is pinned by a pnpm
    override

## [1.1.0] - 2026-09-15

### Added

- **Timesheets** — record how working time is distributed across projects and tasks:
  - Manageable **project & task catalog** (HR Manager / Admin) with a billable flag, client,
    and start/end dates.
  - **Weekly timesheets** (Monday–Sunday) edited as a project × day grid, with 0.25-hour
    steps, a 24-hour daily cap, and a Draft → Submitted → Approved/Rejected lifecycle.
  - **Manager approval workflow** — approve or reject direct reports' weeks (rejection
    requires a comment), with batch approve, approval history, and email notifications.
  - **Working-time reports** — group by employee, project, or department over a date range,
    approved-only by default, with CSV export.
  - Full **audit logging** of entry changes, project/task changes, approvals, and exports.

## [1.0.3] - 2026-09-13

### Security

- Remediate **11** dependency vulnerabilities:
  - `multer` 2.2.0 → 2.3.0 — fixes a DoS via crafted multipart field names
    ([GHSA-wc9g-mqfw-jrwm](https://github.com/advisories/GHSA-wc9g-mqfw-jrwm)),
    a DoS via an oversized array index in field names
    ([GHSA-535w-7cp7-47q4](https://github.com/advisories/GHSA-535w-7cp7-47q4)),
    a file-size-limit bypass via an async `fileFilter` race condition
    ([GHSA-qvfw-j98x-7q72](https://github.com/advisories/GHSA-qvfw-j98x-7q72)), and a file
    descriptor leak on aborted uploads
    ([GHSA-qfvm-cv95-jqjf](https://github.com/advisories/GHSA-qfvm-cv95-jqjf))
  - `nodemailer` 9.0.5 → 9.1.1 — fixes a quadratic-time `addressparser` DoS
    ([GHSA-2x7j-588g-ccc2](https://github.com/advisories/GHSA-2x7j-588g-ccc2)), a
    `resolveContent()` bypass of `disableFileAccess` / `disableUrlAccess`
    ([GHSA-8m3c-c648-2xjj](https://github.com/advisories/GHSA-8m3c-c648-2xjj)), and two
    recipient-domain allow-list bypasses
    ([GHSA-wmmp-3585-3rmp](https://github.com/advisories/GHSA-wmmp-3585-3rmp),
    [GHSA-cc9r-2j5m-2m83](https://github.com/advisories/GHSA-cc9r-2j5m-2m83))
  - `vitest` / `@vitest/coverage-v8` 4.1.10 → 4.1.11 — fixes a path traversal / arbitrary
    file read via the `@vitest/mocker` redirect mock
    ([GHSA-82fw-gwwq-j7x9](https://github.com/advisories/GHSA-82fw-gwwq-j7x9))
  - `js-yaml` 4.3.1 → 4.3.2 — fixes unbounded CPU consumption for empty merge sources
    ([GHSA-2883-xcg3-v3hh](https://github.com/advisories/GHSA-2883-xcg3-v3hh)). It is pulled
    by `stylelint` through `cosmiconfig`, which declares `^4.1.0`, so the fix is pinned by a
    pnpm override rather than a direct dependency bump
  - `colord` 2.9.3 → 2.10.0 — fixes slow rejection of oversized malformed color strings
    ([GHSA-2wm5-q62r-hmrv](https://github.com/advisories/GHSA-2wm5-q62r-hmrv)). It is pulled
    by `stylelint`, which declares `^2.9.3`, and is pinned by a pnpm override

## [1.0.2] - 2026-09-05

### Security

- Remediate **high**-severity transitive dependency vulnerabilities:
  - `mysql2` 3.15.3 → 3.24.3 — fixes an auth-plugin downgrade to `mysql_clear_password`
    that leaks plaintext credentials
    ([GHSA-3f6p-5ww8-9rcr](https://github.com/advisories/GHSA-3f6p-5ww8-9rcr)) and an
    unbounded zlib-inflate decompression-bomb DoS in the compressed protocol handler
    ([GHSA-rgwj-5xj2-c3m3](https://github.com/advisories/GHSA-rgwj-5xj2-c3m3)). It is pulled
    by the Prisma CLI, which pins the vulnerable version exactly
  - `fast-uri` 3.1.5 → 3.1.7 — fixes SSRF / host confusion via malformed IPv6,
    percent-decoding, and IDN normalization
    ([GHSA-5jgf-p345-68v8](https://github.com/advisories/GHSA-5jgf-p345-68v8),
    [GHSA-f65p-4m7j-42xc](https://github.com/advisories/GHSA-f65p-4m7j-42xc),
    [GHSA-fph4-wmhf-6fwf](https://github.com/advisories/GHSA-fph4-wmhf-6fwf),
    [GHSA-jqff-g426-hqxp](https://github.com/advisories/GHSA-jqff-g426-hqxp)). It is pulled by
    `ajv` through the Prisma CLI and stylelint toolchains
  - `qs` 6.15.3 → 6.16.0 — fixes an array-limit bypass via bracket-key comma parsing
    ([GHSA-x5fp-wj9c-mxmx](https://github.com/advisories/GHSA-x5fp-wj9c-mxmx)) and a DoS via
    an attacker-controlled `isBuffer`
    ([GHSA-4mjr-xmp4-gh2g](https://github.com/advisories/GHSA-4mjr-xmp4-gh2g)). It is pulled
    by Express, body-parser, and superagent

- Upgrade engine to Node.js `^24.19.0` and pnpm `^11.21.0`

## [1.0.1] - 2026-09-01

### Security

- Remediate **high**-severity transitive dependency vulnerability:
  - `deepmerge-ts` 1.2.0 → 1.2.1 — fixes a stack exhaustion DoS via recursive object graphs
  exhaustion when merging recursive object graphs
  ([GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx) /
  [CVE-2026-40345](https://nvd.nist.gov/vuln/detail/CVE-2026-40345)). It is pulled by Prisma CLI via @prisma/config
- Enhance API rate limiting and harden document file paths
- Enhance store refresh token in httpOnly cookie

## [1.0.0] - 2026-08-08

### Summary

Peoplevate v1.0 is the **initial release** of the self-hosted Employee
Lifecycle Management System (ELMS). This milestone delivers a complete, spec-driven
platform covering the entire employee journey — from recruitment and onboarding through
attendance & leave, performance management, and offboarding — backed by a hardened
security model and full GDPR compliance.

Key achievements of this release:

- **Full lifecycle coverage** — Recruitment, onboarding, attendance & leave, performance
  evaluation, and offboarding are delivered as end-to-end, workflow-enabled modules.
- **Enterprise-grade security** — argon2id password hashing, JWT with refresh-token
  rotation, account lockout, AES-256-GCM field-level encryption, and versioned key
  management are built in from day one.
- **GDPR-ready by default** — Data subject rights, retention policies, breach notification,
  consent evidence, anomaly detection, and audit logging satisfy the compliance gaps
  identified in the v1.0 Deployment Readiness Assessment.
- **Four-tier RBAC** — A capability-based permission matrix is enforced consistently on
  both the API and the frontend, scoping admin, HR, manager, and employee access.
- **Modern, accessible UI** — A React 19 + Tailwind v4 interface built on Radix UI with a
  responsive, role-aware navigation and a comprehensive self-service area.
- **Monorepo tooling** — pnpm workspaces, shared ESLint/Vitest configs, a strict
  TypeScript baseline, and a full test suite (unit + integration) as a quality gate.
- **Docker deployment** — a full `docker compose` stack (PostgreSQL + backend + frontend
  via Nginx) for one-command self-hosting, with persistent volumes, health checks, and
  automatic migrations on startup.

### Added

#### Core Platform & Auth
- New Express 5 + Prisma 7 backend with a layered `routes → services → config` architecture
  and ESM/TypeScript strict mode.
- Monorepo scaffolding with backend, frontend, and shared config workspaces via pnpm.
- Developer tooling baseline: ESLint flat config, Prettier, Vitest, and CI workflow.
- JSON Web Token authentication with 15-minute access tokens and 7-day rotating refresh
  tokens, including reuse detection via token families.
- Refresh tokens hashed at rest and rotated on every refresh.
- Account lockout after 5 failed attempts (15-minute cooldown) with login rate limiting.
- Password lifecycle: secure login, logout, forgot-password, reset-password, first-time
  setup, and change-password flows.
- Zod-validated environment configuration that fails fast on invalid settings.
- Graceful server shutdown and `node-cron` scheduled job lifecycle management.

#### Organization & Employee Data
- Hierarchical department structure and per-department position management.
- Employee master data with unique employee numbers, encrypted PII, and salary storage.
- Employment change tracking (promotion, transfer, manager change, salary adjustment,
  status change) with before/after value history.
- Employment type and lifecycle status support (new hire, probation, active, on leave,
  terminated) with soft-delete via `deleted_at`.

#### Recruitment & Onboarding
- Job requisition workflow (draft → pending approval → approved → published → closed).
- Candidate pipeline tracking (applied → screening → interview → offer → hired/rejected).
- Interview scheduling and offer letter generation.
- Onboarding task management (document submission, equipment assignment, orientation,
  system access setup).

#### Attendance & Leave
- Attendance clock in/out records with IP capture and configurable grace minutes.
- Leave types, entitlements, policy groups, and annual balance accrual.
- Multi-step leave approval workflow (manager → HR → approved) with balance validation.
- Public holiday calendar management.

#### Performance Management
- Evaluation cycles (probation, mid-year, end-year) with automated probation setup.
- Multi-phase review workflow (self → manager → HR → completed) with optional rebuttal.

#### Offboarding
- Offboarding records for resignation, dismissal, and end of contract.
- Clearance checklist with category-based items.
- Exit interview capture and final settlement management.

#### Documents
- Typed document management (contract, national ID, passport, etc.) with expiry tracking.
- AES-256-GCM encryption at rest for files and sensitive fields, with versioned key support
  and legacy SHA-256 decryption fallback.
- Automated expiry alerts with severity classification.

#### Security, RBAC & Audit
- Four-role capability matrix (admin, HR manager, manager, employee) enforced via middleware
  and protected frontend routes.
- Comprehensive audit logging for every mutation plus sensitive reads, downloads, and exports.
- Helmet security headers (CSP/HSTS), CORS, and request body limits.
- Anomaly detection for failed-login and bulk-download spikes.

#### GDPR & Compliance
- Data subject access rights (access, erasure, portability, rectification) with a queue and
  SLA tracking.
- Retention policies across eight data categories with hard-delete and anonymize actions,
  plus legal hold support.
- Breach notification workflow with 72-hour supervisory authority deadline tracking.
- Consent management with evidence records and withdrawal links.
- IP data minimization (truncation) and configurable retention.
- Scheduled jobs for retention purge, IP minimization, DSAR SLA checks, and breach
  escalation.

#### Frontend & UI
- New React 19 + Vite SPA with Tailwind v4 and Radix UI primitives.
- Role-aware routing with lazy-loaded pages, error boundaries, and Suspense.
- Pages for dashboard, organization, employees, recruitment, attendance & leave,
  performance, offboarding, audit log, and compliance management.
- Self-service profile, my-data (GDPR), and account settings pages.
- Automatic token refresh on 401 with a centralized session-expired handler.
- Mock mode with visible banner and MSW-based network interception for development.

#### Docker Deployment
- `docker-compose.yml` for a single-host self-hosted stack (PostgreSQL 18, backend, frontend
  served by Nginx with `/api` reverse proxy).
- Multi-stage `Dockerfile`s for both apps (non-root runtime user, minimal Alpine/Nginx images).
- `.env.docker.example` template with all required secrets (JWT, field encryption, DB password).
- Automatic `prisma migrate deploy` on backend start, persistent named volumes for the database
  and uploaded documents, and health checks for every service.
- Full operating guide (configure, build, verify, back up, upgrade, harden) in
  [`docs/deployment.md`](./docs/deployment.md).

### Security
- Plaintext passwords, salaries, and national IDs are never logged or stored.
- JWT secrets and encryption keys are environment-only and enforced to be ≥ 32 characters.
- No source maps shipped in production unless explicitly enabled via `VITE_SOURCEMAP`.

---

[Unreleased]: https://github.com/orbivort/peoplevate/compare/v2.1.2...HEAD

[1.0.0]: https://github.com/orbivort/peoplevate/releases/tag/v1.0.0
[1.0.1]: https://github.com/orbivort/peoplevate/compare/v1.0.0...v1.0.1
[1.0.2]: https://github.com/orbivort/peoplevate/compare/v1.0.1...v1.0.2

[1.0.3]: https://github.com/orbivort/peoplevate/compare/v1.0.2...v1.0.3

[1.1.0]: https://github.com/orbivort/peoplevate/compare/v1.0.3...v1.1.0

[1.1.1]: https://github.com/orbivort/peoplevate/compare/v1.1.0...v1.1.1

[1.1.2]: https://github.com/orbivort/peoplevate/compare/v1.1.1...v1.1.2

[1.1.3]: https://github.com/orbivort/peoplevate/compare/v1.1.2...v1.1.3

[1.1.4]: https://github.com/orbivort/peoplevate/compare/v1.1.3...v1.1.4

[2.0.0]: https://github.com/orbivort/peoplevate/compare/v1.1.4...v2.0.0

[2.1.0]: https://github.com/orbivort/peoplevate/compare/v2.0.0...v2.1.0

[2.1.1]: https://github.com/orbivort/peoplevate/compare/v2.1.0...v2.1.1

[2.1.2]: https://github.com/orbivort/peoplevate/compare/v2.1.1...v2.1.2

[2.2.0]: https://github.com/orbivort/peoplevate/compare/v2.1.2...v2.2.0
