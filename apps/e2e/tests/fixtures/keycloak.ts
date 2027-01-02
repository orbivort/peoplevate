import { expect, type APIRequestContext, type Page } from '@playwright/test';
import pg from 'pg';

/**
 * Fixtures for the real-Keycloak SSO suite.
 *
 * The Keycloak container is started by `scripts/run-e2e.mjs` (or pointed at via
 * E2E_KEYCLOAK_URL) with the committed test realm
 * `keycloak/peoplevate-e2e-realm.json`. All credentials below are fixed,
 * test-only values that only work against that local realm.
 */
export const OIDC_ENABLED = process.env.E2E_OIDC_ENABLED !== 'false';

export const KEYCLOAK_URL = (process.env.E2E_KEYCLOAK_URL ?? 'http://localhost:8080').replace(
  /\/$/,
  '',
);
export const KEYCLOAK_REALM = process.env.E2E_KEYCLOAK_REALM ?? 'peoplevate-e2e';
export const KEYCLOAK_ISSUER_URL = `${KEYCLOAK_URL}/realms/${KEYCLOAK_REALM}`;
/** Frontend origin the browser drives / proxied API calls go through. */
export const E2E_BASE_URL = (process.env.E2E_BASE_URL ?? 'http://localhost:5173').replace(
  /\/$/,
  '',
);
const KEYCLOAK_KEYCLOAK_ORIGIN = new URL(KEYCLOAK_URL).origin;
const KEYCLOAK_AUTH_PATH = `/realms/${KEYCLOAK_REALM}/protocol/openid-connect/auth`;
const KEYCLOAK_ADMIN_USERNAME = process.env.E2E_KEYCLOAK_ADMIN_USERNAME ?? 'admin';
const KEYCLOAK_ADMIN_PASSWORD = process.env.E2E_KEYCLOAK_ADMIN_PASSWORD ?? 'peoplevate-e2e-admin';

const DB_URL =
  process.env.E2E_DB_URL ??
  'postgresql://peoplevate:peoplevate@localhost:5432/peoplevate_e2e?schema=public';

/** Keycloak users in the committed realm, paired with the local seed in apps/api/prisma/seed-sso-e2e.ts. */
export const SSO_USERS = {
  /** Existing seeded Peoplevate account (links by verified email). */
  existingEmployee: { email: 'employee@example.com', password: 'Employee@12345!' },
  /** Local EMPLOYEE; Keycloak group pv-employees (mapped, role unchanged). */
  employee: { email: 'sso.employee@example.com', password: 'SsoEmployee@12345!' },
  /** Local EMPLOYEE; Keycloak group pv-managers → becomes MANAGER. */
  manager: { email: 'sso.manager@example.com', password: 'SsoManager@12345!' },
  /** Local EMPLOYEE; Keycloak group pv-admins → becomes ADMIN. */
  admin: { email: 'sso.admin@example.com', password: 'SsoAdmin@12345!' },
  /** Local MANAGER; Keycloak group pv-unmapped (no role map entry) → keeps MANAGER. */
  unmapped: { email: 'sso.unmapped@example.com', password: 'SsoUnmapped@12345!' },
  /** Local PENDING_SETUP; first SSO login activates the account. */
  pending: { email: 'sso.pending@example.com', password: 'SsoPending@12345!' },
  /** Local DEACTIVATED; SSO login is refused. */
  disabled: { email: 'sso.disabled@example.com', password: 'SsoDisabled@12345!' },
  /** Exists only in Keycloak (no local account). */
  unknown: { email: 'sso.unknown@example.com', password: 'SsoUnknown@12345!' },
} as const;

export type SsoUserKey = keyof typeof SSO_USERS;

/** Wait for the click on the SSO button to land on the Keycloak login form. */
export async function expectKeycloakLoginPage(page: Page): Promise<void> {
  await expect(page).toHaveURL(
    (url) => url.origin === KEYCLOAK_KEYCLOAK_ORIGIN && url.pathname === KEYCLOAK_AUTH_PATH,
    { timeout: 20_000 },
  );
  await expect(page.locator('#username')).toBeVisible();
  await expect(page.locator('#password')).toBeVisible();
}

/**
 * Signs in through the real Keycloak login form starting from the Peoplevate
 * login page:
 *   /login → click "Sign in with Keycloak" → Keycloak form → callback → /app.
 * Leaves the browser on whatever page the app lands on (success or error
 * redirect) so callers can assert the outcome.
 */
export async function submitKeycloakLogin(
  page: Page,
  user: { email: string; password: string },
): Promise<void> {
  await page.goto('/login');
  const ssoButton = page.getByRole('link', { name: /Sign in with Keycloak/i });
  await expect(ssoButton).toBeVisible({ timeout: 15_000 });
  await ssoButton.click();

  await expectKeycloakLoginPage(page);
  await page.locator('#username').fill(user.email);
  await page.locator('#password').fill(user.password);
  await page.locator('#kc-login').click();
}

/** Signs in via Keycloak and asserts the browser reaches the authenticated app shell. */
export async function signInViaKeycloak(
  page: Page,
  user: { email: string; password: string },
): Promise<void> {
  await submitKeycloakLogin(page, user);
  await expect(page).toHaveURL(/\/app/, { timeout: 25_000 });
  await expect(page.locator('aside')).toBeVisible({ timeout: 15_000 });
}

/**
 * Opens the account menu and clicks Sign out. Does not assert the destination:
 * OIDC sessions are redirected to the provider's end-session endpoint (which
 * may ask for confirmation) before returning to /login.
 */
export async function signOutThroughUI(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Account menu for/i }).click();
  await page.getByRole('menuitem', { name: /Sign out/i }).click();
}

// ── Keycloak Admin REST API (for disable/enable revocation tests) ────────────

async function keycloakAdminToken(request: APIRequestContext): Promise<string> {
  const res = await request.post(`${KEYCLOAK_URL}/realms/master/protocol/openid-connect/token`, {
    form: {
      grant_type: 'password',
      client_id: 'admin-cli',
      username: KEYCLOAK_ADMIN_USERNAME,
      password: KEYCLOAK_ADMIN_PASSWORD,
    },
  });
  expect(res.ok(), 'Keycloak admin token request should succeed').toBeTruthy();
  const body = (await res.json()) as { access_token?: string };
  expect(body.access_token).toBeTruthy();
  return body.access_token!;
}

/** Enables or disables a user in the test realm via the Admin REST API. */
export async function setKeycloakUserEnabled(
  request: APIRequestContext,
  email: string,
  enabled: boolean,
): Promise<void> {
  const token = await keycloakAdminToken(request);
  const headers = { Authorization: `Bearer ${token}` };
  const base = `${KEYCLOAK_URL}/admin/realms/${KEYCLOAK_REALM}/users`;

  const search = await request.get(`${base}?email=${encodeURIComponent(email)}&exact=true`, {
    headers,
  });
  expect(search.ok(), `Keycloak user lookup for ${email}`).toBeTruthy();
  const users = (await search.json()) as Array<{ id: string }>;
  expect(users.length, `Keycloak user ${email} should exist`).toBeGreaterThan(0);
  const userUrl = `${base}/${users[0]!.id}`;

  const current = await request.get(userUrl, { headers });
  expect(current.ok()).toBeTruthy();
  const representation = (await current.json()) as Record<string, unknown>;

  const update = await request.put(userUrl, {
    headers,
    data: { ...representation, enabled },
  });
  expect(update.status(), `Keycloak user ${email} update`).toBe(204);
}

// ── Database assertions (real persistence of the OIDC callback) ──────────────

async function withDb<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: DB_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end().catch(() => undefined);
  }
}

export interface LocalUserRow {
  id: string;
  email: string;
  role: string;
  status: string;
  oidc_issuer: string | null;
  oidc_subject: string | null;
  deleted_at: Date | null;
}

export async function fetchLocalUser(email: string): Promise<LocalUserRow> {
  const rows = await withDb(async (client) => {
    const result = await client.query<LocalUserRow>(
      `SELECT id, email, role, status, oidc_issuer, oidc_subject, deleted_at
       FROM "User" WHERE email = $1`,
      [email],
    );
    return result.rows;
  });
  expect(rows.length, `local user ${email} should exist`).toBe(1);
  return rows[0]!;
}

export interface AuditRow {
  action: string;
  entity: string;
  entity_id: string | null;
  actor_id: string | null;
  actor_name: string | null;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
}

export async function fetchAuditRows(filter: {
  action: string;
  entity: string;
  entityId?: string;
  actorId?: string;
  order?: 'asc' | 'desc';
}): Promise<AuditRow[]> {
  const clauses = ['action = $1', 'entity = $2'];
  const params: unknown[] = [filter.action, filter.entity];
  if (filter.entityId) {
    params.push(filter.entityId);
    clauses.push(`entity_id = $${params.length}`);
  }
  if (filter.actorId) {
    params.push(filter.actorId);
    clauses.push(`actor_id = $${params.length}`);
  }
  const order = filter.order === 'asc' ? 'ASC' : 'DESC';
  const rows = await withDb(async (client) => {
    const result = await client.query<AuditRow>(
      `SELECT action, entity, entity_id, actor_id, actor_name, old_value, new_value
       FROM "AuditLog"
       WHERE ${clauses.join(' AND ')}
       ORDER BY timestamp ${order}`,
      params,
    );
    return result.rows;
  });
  return rows;
}

/** Counts the user's non-revoked refresh-token rows (session family state). */
export async function countActiveRefreshTokens(email: string): Promise<number> {
  const count = await withDb(async (client) => {
    const result = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM "RefreshToken" rt JOIN "User" u ON u.id = rt.user_id
       WHERE u.email = $1 AND rt.revoked = false`,
      [email],
    );
    return Number(result.rows[0]?.count ?? '0');
  });
  return count;
}
