import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthMethod, Prisma, UserRole, UserStatus } from '#prisma';

const mocks = vi.hoisted(() => {
  class OidcUnavailableError extends Error {
    constructor(message = 'The identity provider is currently unavailable') {
      super(message);
      this.name = 'OidcUnavailableError';
    }
  }
  return {
    OidcUnavailableError,
    userFindUnique: vi.fn(),
    userUpdate: vi.fn(),
    withAuditContext: vi.fn(),
    logAuditEvent: vi.fn(),
    checkFailedLoginSpike: vi.fn(),
    establishSession: vi.fn(),
    buildAuthorizationUrl: vi.fn(),
    exchangeCode: vi.fn(),
    createTransactionSecrets: vi.fn(),
    buildEndSessionUrl: vi.fn(),
  };
});

const testEnv = vi.hoisted(() => ({
  NODE_ENV: 'test',
  OIDC_ENABLED: true,
  OIDC_ISSUER_URL: 'https://idp.example.com/realms/peoplevate',
  OIDC_CLIENT_ID: 'peoplevate',
  OIDC_CLIENT_SECRET: 'client-secret',
  OIDC_REDIRECT_URI: 'https://app.example.com/api/auth/oidc/callback',
  OIDC_POST_LOGOUT_REDIRECT_URI: 'https://app.example.com/login',
  OIDC_SCOPES: 'openid profile email',
  OIDC_ROLES_CLAIM: 'groups',
  OIDC_ROLE_MAP: '{"ADMIN":["pv-admins"],"MANAGER":["pv-managers"]}',
  OIDC_LABEL: 'Sign in with Keycloak',
  OIDC_CLOCK_TOLERANCE_SEC: 60,
  FIELD_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long!',
}));

vi.mock('../config/env.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../config/env.js')>();
  return { ...actual, env: testEnv };
});

vi.mock('../config/prisma.js', () => ({
  prisma: {
    user: { findUnique: mocks.userFindUnique, update: mocks.userUpdate },
    refreshToken: { updateMany: vi.fn(), create: vi.fn() },
  },
}));

vi.mock('../utils/audit-context.js', () => ({ withAuditContext: mocks.withAuditContext }));
vi.mock('./audit-service.js', () => ({ logAuditEvent: mocks.logAuditEvent }));
vi.mock('./breach-service.js', () => ({ checkFailedLoginSpike: mocks.checkFailedLoginSpike }));
vi.mock('./auth-service.js', () => ({
  establishSession: mocks.establishSession,
  normalizeIp: (ip?: string) => (ip ? ip.replace(/^::ffff:/, '') : null),
}));
vi.mock('./oidc-client.js', () => ({
  OidcUnavailableError: mocks.OidcUnavailableError,
  buildAuthorizationUrl: mocks.buildAuthorizationUrl,
  exchangeCode: mocks.exchangeCode,
  createTransactionSecrets: mocks.createTransactionSecrets,
  buildEndSessionUrl: mocks.buildEndSessionUrl,
  refreshProviderToken: vi.fn(),
}));

import { encrypt } from '../utils/crypto.js';
import * as oidcService from './oidc-service.js';

const ISSUER = testEnv.OIDC_ISSUER_URL;

const baseUser = {
  id: 'user-1',
  email: 'john@example.com',
  role: UserRole.EMPLOYEE,
  status: UserStatus.ACTIVE,
  deleted_at: null as Date | null,
  oidc_issuer: null as string | null,
  oidc_subject: null as string | null,
  setup_token: 'setup-token' as string | null,
  setup_token_expires: new Date(Date.now() + 3600_000) as Date | null,
  employee: { id: 'emp-1' },
};

function tx(overrides: Record<string, unknown> = {}) {
  return {
    state: 'state-1',
    nonce: 'nonce-1',
    codeVerifier: 'verifier-1',
    returnTo: '/app/employees',
    issuedAt: Date.now(),
    ...overrides,
  };
}

function sealTx(overrides: Record<string, unknown> = {}): string {
  return encrypt(JSON.stringify(tx(overrides)));
}

function callbackUrl(params: Record<string, string>) {
  const url = new URL('https://app.example.com/api/auth/oidc/callback');
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url;
}

function verifiedIdentity(overrides: Record<string, unknown> = {}) {
  const claims = {
    sub: 'sub-1',
    email: 'john@example.com',
    email_verified: true,
    groups: ['pv-managers'],
    ...overrides,
  };
  return {
    sub: String(claims.sub),
    email: 'john@example.com',
    emailVerified: true,
    claims,
  };
}

function mockSession(role: UserRole = UserRole.EMPLOYEE) {
  mocks.establishSession.mockResolvedValue({
    accessToken: 'local-access',
    refreshToken: 'local-refresh',
    user: { id: 'user-1', email: 'john@example.com', role, employeeId: 'emp-1' },
  });
}

describe('oidc-service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    testEnv.OIDC_ENABLED = true;
    testEnv.OIDC_ROLE_MAP = '{"ADMIN":["pv-admins"],"MANAGER":["pv-managers"]}';
    mocks.withAuditContext.mockImplementation(
      (_prisma: unknown, _id: unknown, _name: unknown, fn: (tx: unknown) => unknown) =>
        fn({ user: { update: mocks.userUpdate } }),
    );
    mocks.userUpdate.mockResolvedValue({});
    mocks.logAuditEvent.mockResolvedValue(undefined);
    mocks.checkFailedLoginSpike.mockResolvedValue(undefined);
    mockSession();
  });

  describe('sanitizeReturnTo', () => {
    it('keeps root-relative paths and rejects anything that can leave the origin', () => {
      expect(oidcService.sanitizeReturnTo('/app/employees?tab=1')).toBe('/app/employees?tab=1');
      expect(oidcService.sanitizeReturnTo('/')).toBe('/');
      expect(oidcService.sanitizeReturnTo('//evil.example.com')).toBe('/');
      expect(oidcService.sanitizeReturnTo('https://evil.example.com/app')).toBe('/');
      expect(oidcService.sanitizeReturnTo('/\\evil.example.com')).toBe('/');
      expect(oidcService.sanitizeReturnTo('javascript:alert(1)')).toBe('/');
      expect(oidcService.sanitizeReturnTo('/app\nx')).toBe('/');
      expect(oidcService.sanitizeReturnTo('')).toBe('/');
      expect(oidcService.sanitizeReturnTo('x'.repeat(600))).toBe('/');
      expect(oidcService.sanitizeReturnTo(undefined)).toBe('/');
      expect(oidcService.sanitizeReturnTo(['/app'])).toBe('/');
    });
  });

  describe('claim extraction and role mapping', () => {
    it('resolves nested dot-path claims', () => {
      expect(
        oidcService.getClaimPath({ realm_access: { roles: ['a'] } }, 'realm_access.roles'),
      ).toEqual(['a']);
      expect(oidcService.getClaimPath({ groups: ['g'] }, 'missing.path')).toBeUndefined();
      expect(oidcService.getClaimPath({ groups: 'not-array' }, 'groups.deep')).toBeUndefined();
    });

    it('maps groups to the highest-privilege matching role', () => {
      const roleMap = {
        ADMIN: ['pv-admins'],
        MANAGER: ['pv-managers'],
        EMPLOYEE: ['pv-employees'],
      };
      expect(oidcService.mapRoleFromClaims(['pv-managers'], roleMap)).toBe(UserRole.MANAGER);
      expect(oidcService.mapRoleFromClaims(['pv-employees', 'pv-managers'], roleMap)).toBe(
        UserRole.MANAGER,
      );
      expect(oidcService.mapRoleFromClaims(['pv-managers', 'pv-admins'], roleMap)).toBe(
        UserRole.ADMIN,
      );
      expect(oidcService.mapRoleFromClaims(['pv-unknown'], roleMap)).toBeNull();
      expect(oidcService.mapRoleFromClaims([42, null], roleMap)).toBeNull();
      expect(oidcService.mapRoleFromClaims(undefined, roleMap)).toBeNull();
      expect(oidcService.mapRoleFromClaims(['pv-admins'], {})).toBeNull();
    });
  });

  describe('beginLogin', () => {
    it('returns the provider URL and seals the transaction into an encrypted cookie', async () => {
      mocks.createTransactionSecrets.mockReturnValue({
        state: 'state-1',
        nonce: 'nonce-1',
        codeVerifier: 'verifier-1',
      });
      mocks.buildAuthorizationUrl.mockImplementation(
        async () => 'https://idp.example.com/auth?x=1',
      );

      const result = await oidcService.beginLogin('/app/employees');

      expect(result.authorizationUrl).toBe('https://idp.example.com/auth?x=1');
      expect(mocks.buildAuthorizationUrl).toHaveBeenCalledWith(
        expect.objectContaining({
          state: 'state-1',
          nonce: 'nonce-1',
          codeVerifier: 'verifier-1',
          returnTo: '/app/employees',
        }),
      );
      // The cookie payload is encrypted (no plaintext state visible).
      expect(result.transactionCookie).not.toContain('state-1');
      expect(result.transactionCookie.split(':')).toHaveLength(3);
    });

    it('sanitizes a hostile returnTo before sealing it', async () => {
      mocks.createTransactionSecrets.mockReturnValue({
        state: 's',
        nonce: 'n',
        codeVerifier: 'v',
      });
      mocks.buildAuthorizationUrl.mockResolvedValue('https://idp.example.com/auth');
      await oidcService.beginLogin('//evil.example.com');

      const passed = mocks.buildAuthorizationUrl.mock.calls[0]?.[0] as { returnTo: string };
      expect(passed.returnTo).toBe('/');
    });
  });

  describe('completeLogin', () => {
    function arrangeUser(user: unknown, roles: UserRole = UserRole.EMPLOYEE) {
      mocks.userFindUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(user);
      mockSession(roles);
    }

    it('links an existing account by verified email, maps the role and starts a session', async () => {
      arrangeUser(baseUser, UserRole.MANAGER);
      mocks.exchangeCode.mockResolvedValue({
        identity: verifiedIdentity(),
        refreshToken: 'kc-refresh-token',
      });

      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
        ipAddress: '203.0.113.5',
      });

      expect(outcome).toEqual({
        status: 'session',
        refreshToken: 'local-refresh',
        user: {
          id: 'user-1',
          email: 'john@example.com',
          role: UserRole.MANAGER,
          employeeId: 'emp-1',
        },
        returnTo: '/app/employees',
      });
      // Lookup order: bound subject first, then email for linking.
      expect(mocks.userFindUnique).toHaveBeenNthCalledWith(1, {
        where: { oidc_issuer_oidc_subject: { oidc_issuer: ISSUER, oidc_subject: 'sub-1' } },
        include: { employee: { select: { id: true } } },
      });
      expect(mocks.userFindUnique).toHaveBeenNthCalledWith(2, {
        where: { email: 'john@example.com' },
        include: { employee: { select: { id: true } } },
      });
      // Binding update, then the mapped role update; both attributed to the user.
      expect(mocks.userUpdate).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { oidc_issuer: ISSUER, oidc_subject: 'sub-1' },
      });
      expect(mocks.userUpdate).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { role: UserRole.MANAGER },
      });
      expect(mocks.withAuditContext).toHaveBeenCalledWith(
        expect.anything(),
        'user-1',
        'john@example.com',
        expect.any(Function),
      );
      expect(mocks.establishSession).toHaveBeenCalledWith(
        {
          id: 'user-1',
          email: 'john@example.com',
          role: UserRole.MANAGER,
          employeeId: 'emp-1',
        },
        { authMethod: AuthMethod.OIDC, oidcRefreshToken: 'kc-refresh-token' },
      );
      expect(mocks.logAuditEvent).not.toHaveBeenCalled();
    });

    it('authenticates an already-bound user by subject without needing an email claim', async () => {
      mocks.userFindUnique.mockResolvedValueOnce({
        ...baseUser,
        oidc_issuer: ISSUER,
        oidc_subject: 'sub-1',
      });
      mocks.exchangeCode.mockResolvedValue({
        identity: {
          sub: 'sub-1',
          email: undefined,
          emailVerified: false,
          claims: { sub: 'sub-1' },
        },
        refreshToken: 'kc-refresh-token',
      });

      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
      });

      expect(outcome.status).toBe('session');
      expect(mocks.userFindUnique).toHaveBeenCalledTimes(1);
      expect(mocks.userUpdate).not.toHaveBeenCalled();
      expect(mocks.establishSession).toHaveBeenCalledWith(
        expect.objectContaining({ role: UserRole.EMPLOYEE }),
        { authMethod: AuthMethod.OIDC, oidcRefreshToken: 'kc-refresh-token' },
      );
    });

    it('keeps the local role when no mapped group matches', async () => {
      mocks.userFindUnique.mockResolvedValueOnce({
        ...baseUser,
        oidc_issuer: ISSUER,
        oidc_subject: 'sub-1',
      });
      mocks.exchangeCode.mockResolvedValue({
        identity: verifiedIdentity({ groups: ['some-other-group'] }),
        refreshToken: 'kc-refresh-token',
      });

      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
      });

      expect(outcome.status).toBe('session');
      expect(mocks.userUpdate).not.toHaveBeenCalled();
      expect(mocks.establishSession).toHaveBeenCalledWith(
        expect.objectContaining({ role: UserRole.EMPLOYEE }),
        expect.anything(),
      );
    });

    it('activates a PENDING_SETUP invitee on first verified SSO login', async () => {
      mocks.userFindUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({
        ...baseUser,
        status: UserStatus.PENDING_SETUP,
      });
      mocks.exchangeCode.mockResolvedValue({
        identity: {
          sub: 'sub-1',
          email: 'john@example.com',
          emailVerified: true,
          claims: { sub: 'sub-1' },
        },
        refreshToken: 'kc-refresh-token',
      });

      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
      });

      expect(outcome.status).toBe('session');
      expect(mocks.userUpdate).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: {
          status: UserStatus.ACTIVE,
          setup_token: null,
          setup_token_expires: null,
        },
      });
    });

    it('continues when a concurrent first login wins the subject-binding race', async () => {
      mocks.userFindUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(baseUser)
        .mockResolvedValueOnce({ ...baseUser, oidc_subject: 'sub-1', oidc_issuer: ISSUER });
      mocks.userUpdate.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );
      mocks.exchangeCode.mockResolvedValue({
        identity: verifiedIdentity({ groups: [] }),
        refreshToken: 'kc-refresh-token',
      });

      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
      });

      expect(outcome.status).toBe('session');
    });

    it('refuses an unknown email without provisioning an account', async () => {
      mocks.userFindUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
      mocks.exchangeCode.mockResolvedValue({
        identity: verifiedIdentity(),
        refreshToken: 'kc-refresh-token',
      });

      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
        ipAddress: '203.0.113.5',
      });

      expect(outcome).toEqual({ status: 'error', code: 'sso_no_account' });
      expect(mocks.establishSession).not.toHaveBeenCalled();
      expect(mocks.logAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: null,
          actorName: null,
          action: 'LOGIN',
          entity: 'AUTH',
          entityId: '203.0.113.5',
          newValue: { outcome: 'FAILED', reason: 'OIDC_NO_ACCOUNT' },
        }),
      );
      expect(mocks.checkFailedLoginSpike).toHaveBeenCalledWith('203.0.113.5');
    });

    it('refuses to link an email when the provider has not verified it', async () => {
      mocks.userFindUnique.mockResolvedValueOnce(null);
      mocks.exchangeCode.mockResolvedValue({
        identity: { ...verifiedIdentity(), emailVerified: false },
        refreshToken: 'kc-refresh-token',
      });

      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
      });

      expect(outcome).toEqual({ status: 'error', code: 'sso_no_account' });
      // Only the subject lookup ran; the email was never used to link.
      expect(mocks.userFindUnique).toHaveBeenCalledTimes(1);
    });

    it('refuses an email already bound to a different subject', async () => {
      mocks.userFindUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ ...baseUser, oidc_issuer: ISSUER, oidc_subject: 'sub-other' });
      mocks.exchangeCode.mockResolvedValue({
        identity: verifiedIdentity(),
        refreshToken: 'kc-refresh-token',
      });

      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
      });

      expect(outcome).toEqual({ status: 'error', code: 'sso_no_account' });
      expect(mocks.userUpdate).not.toHaveBeenCalled();
      expect(mocks.logAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          newValue: { outcome: 'FAILED', reason: 'OIDC_ACCOUNT_CONFLICT' },
        }),
      );
    });

    it('refuses a deactivated local account', async () => {
      mocks.userFindUnique.mockResolvedValueOnce({
        ...baseUser,
        oidc_subject: 'sub-1',
        oidc_issuer: ISSUER,
        status: UserStatus.DEACTIVATED,
      });
      mocks.exchangeCode.mockResolvedValue({
        identity: verifiedIdentity(),
        refreshToken: 'kc-refresh-token',
      });

      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
      });

      expect(outcome).toEqual({ status: 'error', code: 'sso_account_disabled' });
      expect(mocks.establishSession).not.toHaveBeenCalled();
    });

    it('refuses a deactivated local account matched by email without binding the subject', async () => {
      mocks.userFindUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({
        ...baseUser,
        status: UserStatus.DEACTIVATED,
      });
      mocks.exchangeCode.mockResolvedValue({
        identity: verifiedIdentity(),
        refreshToken: 'kc-refresh-token',
      });

      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
      });

      expect(outcome).toEqual({ status: 'error', code: 'sso_account_disabled' });
      expect(mocks.userUpdate).not.toHaveBeenCalled();
      expect(mocks.establishSession).not.toHaveBeenCalled();
    });

    it('refuses a soft-deleted local account', async () => {
      mocks.userFindUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({
        ...baseUser,
        deleted_at: new Date(),
      });
      mocks.exchangeCode.mockResolvedValue({
        identity: verifiedIdentity(),
        refreshToken: 'kc-refresh-token',
      });

      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
      });

      expect(outcome).toEqual({ status: 'error', code: 'sso_no_account' });
    });

    it('rejects a missing transaction cookie', async () => {
      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: undefined,
      });

      expect(outcome).toEqual({ status: 'error', code: 'sso_invalid_response' });
      expect(mocks.exchangeCode).not.toHaveBeenCalled();
      expect(mocks.logAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          newValue: { outcome: 'FAILED', reason: 'OIDC_INVALID_TRANSACTION' },
        }),
      );
    });

    it('rejects a tampered transaction cookie', async () => {
      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: 'not:a:valid:ciphertext',
      });

      expect(outcome).toEqual({ status: 'error', code: 'sso_invalid_response' });
      expect(mocks.exchangeCode).not.toHaveBeenCalled();
    });

    it('rejects an expired transaction', async () => {
      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: sealTx({ issuedAt: Date.now() - 11 * 60 * 1000 }),
      });

      expect(outcome).toEqual({ status: 'error', code: 'sso_invalid_response' });
      expect(mocks.exchangeCode).not.toHaveBeenCalled();
    });

    it('rejects a state mismatch before touching the provider', async () => {
      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'forged-state' }),
        rawTransactionCookie: sealTx(),
        ipAddress: '198.51.100.7',
      });

      expect(outcome).toEqual({ status: 'error', code: 'sso_invalid_response' });
      expect(mocks.exchangeCode).not.toHaveBeenCalled();
      expect(mocks.logAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          entityId: '198.51.100.7',
          newValue: { outcome: 'FAILED', reason: 'OIDC_STATE_MISMATCH' },
        }),
      );
    });

    it('maps provider access_denied to sso_denied after validating state', async () => {
      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ error: 'access_denied', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
      });

      expect(outcome).toEqual({ status: 'error', code: 'sso_denied' });
      expect(mocks.exchangeCode).not.toHaveBeenCalled();
    });

    it('maps other provider errors to sso_invalid_response without echoing them', async () => {
      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ error: 'server_error', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
      });

      expect(outcome).toEqual({ status: 'error', code: 'sso_invalid_response' });
      expect(mocks.logAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          newValue: { outcome: 'FAILED', reason: 'OIDC_PROVIDER_ERROR' },
        }),
      );
    });

    it('maps a provider outage to sso_unavailable', async () => {
      mocks.exchangeCode.mockRejectedValue(new mocks.OidcUnavailableError());

      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
      });

      expect(outcome).toEqual({ status: 'error', code: 'sso_unavailable' });
    });

    it('maps token-exchange rejections (bad code, bad nonce, bad signature) to sso_invalid_response', async () => {
      mocks.exchangeCode.mockRejectedValue(new Error('invalid_grant'));

      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'bad-code', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
      });

      expect(outcome).toEqual({ status: 'error', code: 'sso_invalid_response' });
      expect(mocks.logAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          newValue: { outcome: 'FAILED', reason: 'OIDC_INVALID_RESPONSE' },
        }),
      );
    });

    it('refuses every login while OIDC is disabled', async () => {
      testEnv.OIDC_ENABLED = false;

      const outcome = await oidcService.completeLogin({
        callbackUrl: callbackUrl({ code: 'code-1', state: 'state-1' }),
        rawTransactionCookie: sealTx(),
      });

      expect(outcome).toEqual({ status: 'error', code: 'sso_unavailable' });
      expect(mocks.exchangeCode).not.toHaveBeenCalled();
    });
  });

  describe('buildLogoutUrl', () => {
    it('returns the provider end-session URL when enabled', async () => {
      mocks.buildEndSessionUrl.mockResolvedValue(
        'https://idp.example.com/realms/peoplevate/protocol/openid-connect/logout?client_id=peoplevate',
      );

      await expect(oidcService.buildLogoutUrl()).resolves.toContain('openid-connect/logout');
    });

    it('returns undefined when disabled or the provider call fails', async () => {
      testEnv.OIDC_ENABLED = false;
      await expect(oidcService.buildLogoutUrl()).resolves.toBeUndefined();

      testEnv.OIDC_ENABLED = true;
      mocks.buildEndSessionUrl.mockRejectedValue(new Error('no end_session_endpoint'));
      await expect(oidcService.buildLogoutUrl()).resolves.toBeUndefined();
    });
  });
});
