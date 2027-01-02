import { expect, test } from '@playwright/test';
import {
  E2E_BASE_URL,
  KEYCLOAK_ISSUER_URL,
  OIDC_ENABLED,
  SSO_USERS,
  countActiveRefreshTokens,
  expectKeycloakLoginPage,
  fetchAuditRows,
  fetchLocalUser,
  setKeycloakUserEnabled,
  signInViaKeycloak,
  signOutThroughUI,
  submitKeycloakLogin,
} from './fixtures/keycloak.js';

/**
 * Real Keycloak OIDC single sign-on journeys.
 *
 * Unlike the API unit tests (which stub the provider), this suite drives a real
 * browser through a real Keycloak container started by `scripts/run-e2e.mjs`
 * with the committed test realm. It covers the full redirect → callback → ID
 * token validation → local session path, account linking, role mapping,
 * federated logout and provider-side revocation.
 */
test.describe('OIDC SSO via Keycloak', () => {
  test.skip(!OIDC_ENABLED, 'SSO suite skipped (E2E_OIDC_ENABLED=false)');

  test('login page offers SSO alongside the password form', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('link', { name: 'Sign in with Keycloak' })).toBeVisible({
      timeout: 15_000,
    });
    // Password login stays available (break-glass).
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Sign in$/ })).toBeVisible();
  });

  test('links an existing account by verified email and keeps the session on reload', async ({
    page,
  }) => {
    await signInViaKeycloak(page, SSO_USERS.existingEmployee);

    const local = await fetchLocalUser(SSO_USERS.existingEmployee.email);
    expect(local.role).toBe('EMPLOYEE');
    expect(local.oidc_issuer).toBe(KEYCLOAK_ISSUER_URL);
    expect(local.oidc_subject).toBeTruthy();

    // The SPA silently refreshes from the httpOnly cookie after a reload.
    await page.reload();
    await expect(page.locator('aside')).toBeVisible({ timeout: 20_000 });

    // Successful login is audited as LOGIN/AUTH with the user as actor.
    const audits = await fetchAuditRows({
      action: 'LOGIN',
      entity: 'AUTH',
      actorId: local.id,
    });
    expect(audits.length).toBeGreaterThan(0);
  });

  test('maps Keycloak group pv-managers to MANAGER and enforces the new role', async ({ page }) => {
    await signInViaKeycloak(page, SSO_USERS.manager);

    const local = await fetchLocalUser(SSO_USERS.manager.email);
    expect(local.role).toBe('MANAGER');

    // The role change is persisted through an audited Users update attributed
    // to the user (database audit trigger with the request actor context).
    const updates = await fetchAuditRows({ action: 'UPDATE', entity: 'USERS', actorId: local.id });
    const roleRow = updates.find(
      (row) => (row.new_value as { role?: string } | null)?.role === 'MANAGER',
    );
    expect(roleRow, 'role-change audit row should exist').toBeTruthy();

    // Managers are not admins: the admin-only users page redirects away.
    await page.goto('/app/users');
    await expect(page).toHaveURL(/\/app\/?$/, { timeout: 15_000 });
  });

  test('maps Keycloak group pv-admins to ADMIN and grants access to the admin-only page', async ({
    page,
  }) => {
    await signInViaKeycloak(page, SSO_USERS.admin);

    const local = await fetchLocalUser(SSO_USERS.admin.email);
    expect(local.role).toBe('ADMIN');

    await page.goto('/app/users');
    await expect(page).toHaveURL(/\/app\/users/, { timeout: 15_000 });
    await expect(page.locator('aside')).toBeVisible();
  });

  test('keeps the local role when the Keycloak group is not mapped', async ({ page }) => {
    await signInViaKeycloak(page, SSO_USERS.unmapped);

    const local = await fetchLocalUser(SSO_USERS.unmapped.email);
    // Local seed role is MANAGER; pv-unmapped has no OIDC_ROLE_MAP entry.
    expect(local.role).toBe('MANAGER');
    expect(local.oidc_subject).toBeTruthy();
  });

  test('activates a PENDING_SETUP invitee on first verified SSO login', async ({ page }) => {
    const before = await fetchLocalUser(SSO_USERS.pending.email);
    expect(before.status).toBe('PENDING_SETUP');

    await signInViaKeycloak(page, SSO_USERS.pending);

    const after = await fetchLocalUser(SSO_USERS.pending.email);
    expect(after.status).toBe('ACTIVE');
    expect(after.oidc_subject).toBeTruthy();
  });

  test('refuses an unknown identity (no auto-provisioning) and shows a general error', async ({
    page,
  }) => {
    await submitKeycloakLogin(page, SSO_USERS.unknown);

    await expect(page).toHaveURL(/\/login/, { timeout: 25_000 });
    await expect(page.getByRole('alert')).toContainText(
      'No Peoplevate account is linked to this identity.',
    );
    // The ?sso_error code is stripped from the address bar.
    expect(page.url()).not.toContain('sso_error');
    const cookies = await page.context().cookies();
    expect(cookies.some((cookie) => cookie.name === 'refresh_token')).toBe(false);

    await page.goto('/app');
    await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });
  });

  test('refuses a deactivated local account with a clear message', async ({ page }) => {
    await submitKeycloakLogin(page, SSO_USERS.disabled);

    await expect(page).toHaveURL(/\/login/, { timeout: 25_000 });
    await expect(page.getByRole('alert')).toContainText('This account is deactivated or disabled.');
    const local = await fetchLocalUser(SSO_USERS.disabled.email);
    expect(local.status).toBe('DEACTIVATED');
    expect(local.oidc_subject).toBeNull();

    const cookies = await page.context().cookies();
    expect(cookies.some((cookie) => cookie.name === 'refresh_token')).toBe(false);
  });

  test('rejects a forged callback without any transaction cookie', async ({ page }) => {
    const res = await page.request.get(
      `${E2E_BASE_URL}/api/auth/oidc/callback?code=forged&state=forged`,
      { maxRedirects: 0 },
    );
    expect(res.status()).toBe(302);
    expect(res.headers()['location']).toContain('/login?sso_error=sso_invalid_response');

    const cookies = await page.context().cookies();
    expect(cookies.some((cookie) => cookie.name === 'refresh_token')).toBe(false);
  });

  test('federated logout ends both the local session and the Keycloak SSO session', async ({
    page,
  }) => {
    await signInViaKeycloak(page, SSO_USERS.existingEmployee);

    // Watch for the full-page navigation to Keycloak's end-session endpoint.
    const keycloakLogoutRequest = page.waitForRequest(
      (req) => req.url().includes('/protocol/openid-connect/logout'),
      { timeout: 25_000 },
    );
    await signOutThroughUI(page);
    await keycloakLogoutRequest;

    // Keycloak confirms RP-initiated logout when no id_token_hint is supplied.
    await expect(page).toHaveURL(/\/protocol\/openid-connect\/logout/, { timeout: 25_000 });
    await page.getByRole('button', { name: /^Log ?out$/i }).click();

    await expect(page).toHaveURL(/\/login/, { timeout: 25_000 });
    const cookies = await page.context().cookies();
    expect(cookies.some((cookie) => cookie.name === 'refresh_token')).toBe(false);

    // The Keycloak SSO session is gone: clicking SSO again shows the login form
    // instead of silently re-authenticating.
    await page.getByRole('link', { name: 'Sign in with Keycloak' }).click();
    await expectKeycloakLoginPage(page);
  });

  test('disabling the user in Keycloak ends the local session on the next refresh', async ({
    page,
  }) => {
    await signInViaKeycloak(page, SSO_USERS.employee);

    const refreshUrl = `${E2E_BASE_URL}/api/auth/refresh`;
    const before = await page.request.post(refreshUrl);
    expect(before.status()).toBe(200);

    await setKeycloakUserEnabled(page.request, SSO_USERS.employee.email, false);
    try {
      const revoked = await page.request.post(refreshUrl);
      expect(revoked.status()).toBe(401);
      expect(await countActiveRefreshTokens(SSO_USERS.employee.email)).toBe(0);
    } finally {
      await setKeycloakUserEnabled(page.request, SSO_USERS.employee.email, true);
    }
  });

  test('audit trail records refused SSO attempts with reason codes only (no PII)', async () => {
    const rows = await fetchAuditRows({ action: 'LOGIN', entity: 'AUTH' });
    const failed = rows.filter(
      (row) => (row.new_value as { outcome?: string } | null)?.outcome === 'FAILED',
    );
    const reasons = failed.map((row) => (row.new_value as { reason?: string } | null)?.reason);
    expect(reasons).toContain('OIDC_NO_ACCOUNT');
    expect(reasons).toContain('OIDC_ACCOUNT_DISABLED');

    for (const row of failed) {
      const serialized = JSON.stringify(row.new_value);
      expect(serialized).not.toContain('@');
      expect(serialized).not.toMatch(/token|secret|code/i);
    }
  });
});
