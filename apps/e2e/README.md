# @peoplevate/e2e — End-to-End Tests

Focused, real-browser E2E coverage for Peoplevate's **critical business journeys**.
Unlike the unit and integration suites, these tests close the seam that those
cannot see: the **browser → Vite proxy → real backend → seeded database** path,
including routing/RBAC gating, token refresh, and stateful cross-role workflows.

This is deliberately a **small smoke layer**, not a UI-coverage mirror. The
backend integration tests already verify the state machines and data correctness
against a real PostgreSQL; these specs verify the wiring and the journeys a user
actually clicks.

## Scope

| Spec                              | Journey                                                                                                                          |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `auth-rbac.spec.ts`               | Login, unauthenticated redirect, role-gated navigation, admin-only route guards                                                  |
| `recruitment-requisition.spec.ts` | Requisition Draft → Pending → Approved → Published + auto job-posting side-effect                                                |
| `attendance-leave.spec.ts`        | Employee submits leave → Manager approves (cross-role approval chain)                                                            |
| `attendance-clock.spec.ts`        | Clock in / clock out → AttendanceRecord persisted                                                                                |
| `offboarding.spec.ts`             | Employee self-resignation → OffboardingRecord INITIATED                                                                          |
| `sso-keycloak.spec.ts`            | Real Keycloak OIDC SSO: login, email linking, group→role mapping, error paths, federated logout, refresh revocation, audit trail |

## How it works

`scripts/run-e2e.mjs` orchestrates everything in one command:

1. Drops + recreates the **`peoplevate_e2e`** database (isolated from dev/CI data).
2. Applies Prisma migrations and runs the backend seed (demo accounts) plus the
   SSO E2E seed (local accounts paired with the Keycloak test realm).
3. Starts a **real Keycloak** container (`quay.io/keycloak/keycloak:26.8.2`),
   importing the committed test realm `keycloak/peoplevate-e2e-realm.json`, and
   waits for its OIDC discovery document.
4. Boots the **real backend** (`DATABASE_URL` → E2E DB, `OIDC_*` wired to the
   Keycloak container) and the **real frontend** (`VITE_USE_MOCK=false`).
5. Waits for `/health` + the frontend, then runs Playwright.
6. Tears the frontend, backend and Keycloak container down.

## Prerequisites

- The development PostgreSQL container running (`pnpm db:up`; defaults below). No local
  PostgreSQL installation is required.
- Docker available to run the Keycloak container for `sso-keycloak.spec.ts` (set
  `E2E_OIDC_ENABLED=false` to skip SSO, or `E2E_KEYCLOAK_URL` to reuse an external
  Keycloak with the `peoplevate-e2e` realm already imported).
- `@playwright/test` browsers installed once:
  ```bash
  pnpm test:e2e:install
  ```
- Backend env secrets are reused from the repository-root `.env` (the
  orchestration passes them through to the spawned backend).

## Run

```bash
# From repo root — boots servers, resets + seeds the DB, runs the suite.
pnpm test:e2e

# Only the Keycloak SSO spec (against the same harness):
pnpm test:e2e -- sso-keycloak.spec.ts
```

### Configuration (repository-root `.env`, all optional)

| Variable                      | Default                                                                                  |
| ----------------------------- | ---------------------------------------------------------------------------------------- |
| `E2E_BASE_URL`                | `http://localhost:5173`                                                                  |
| `E2E_API_URL`                 | `http://localhost:4000`                                                                  |
| `E2E_DB_URL`                  | `postgresql://peoplevate:peoplevate@localhost:5432/peoplevate_e2e?schema=public`         |
| `E2E_SKIP_DB_RESET`           | `false` (set `true` to keep existing E2E DB state)                                       |
| `E2E_OIDC_ENABLED`            | `true` (set `false` to skip Keycloak and the SSO spec)                                   |
| `E2E_KEYCLOAK_URL`            | `http://localhost:8080` (when set, reuses an external Keycloak; not stopped on teardown) |
| `E2E_KEYCLOAK_IMAGE`          | `quay.io/keycloak/keycloak:26.8.2`                                                       |
| `E2E_KEYCLOAK_ADMIN_USERNAME` | fixed test-only `admin`                                                                  |
| `E2E_KEYCLOAK_ADMIN_PASSWORD` | fixed test-only `peoplevate-e2e-admin`                                                   |

`keycloak/peoplevate-e2e-realm.json` and `tests/fixtures/keycloak.ts` contain
**fixed test-only** credentials (realm users, OIDC client secret, Keycloak admin).
They exist only for this disposable local container and must never be reused
outside E2E.

### Manual / debugging

```bash
# Run only Playwright against already-running servers:
pnpm --filter @peoplevate/e2e test
# or
pnpm --filter @peoplevate/e2e test:headed
```

## CI

E2E is a **release-stability check**, not part of the fast `pnpm run ci` gate. The `e2e` job in
`.github/workflows/ci.yml` runs `pnpm test:e2e` against a dedicated PostgreSQL service. The harness
resets its own `peoplevate_e2e` database and never touches dev or CI test data.
