import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import express from 'express';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';

const mocks = vi.hoisted(() => {
  class OidcUnavailableError extends Error {
    constructor(message = 'The identity provider is currently unavailable') {
      super(message);
      this.name = 'OidcUnavailableError';
    }
  }
  return {
    OidcUnavailableError,
    isOidcEnabled: vi.fn(),
    beginLogin: vi.fn(),
    completeLogin: vi.fn(),
    buildLogoutUrl: vi.fn(),
  };
});

interface OidcTestEnv {
  NODE_ENV: 'test' | 'production' | 'development';
  CORS_ORIGIN: string;
  JWT_REFRESH_EXPIRES_IN: string;
  OIDC_ENABLED: boolean;
  OIDC_LABEL: string;
  OIDC_REDIRECT_URI: string | undefined;
  OIDC_POST_LOGOUT_REDIRECT_URI: string | undefined;
}

const testEnv: OidcTestEnv = vi.hoisted(() => ({
  NODE_ENV: 'test',
  CORS_ORIGIN: 'https://app.example.com',
  JWT_REFRESH_EXPIRES_IN: '7d',
  OIDC_ENABLED: true,
  OIDC_LABEL: 'Sign in with Keycloak',
  OIDC_REDIRECT_URI: 'https://app.example.com/api/auth/oidc/callback',
  OIDC_POST_LOGOUT_REDIRECT_URI: 'https://app.example.com/login',
}));

vi.mock('../config/env.js', () => ({ env: testEnv }));
vi.mock('../middleware/rate-limiter.js', () => ({
  loginRateLimiter: (_req: Request, _res: Response, next: NextFunction) => next(),
}));
vi.mock('../services/oidc-service.js', () => ({
  isOidcEnabled: mocks.isOidcEnabled,
  beginLogin: mocks.beginLogin,
  completeLogin: mocks.completeLogin,
  buildLogoutUrl: mocks.buildLogoutUrl,
}));
vi.mock('../services/oidc-client.js', () => ({
  OidcUnavailableError: mocks.OidcUnavailableError,
}));

import { oidcRoutes } from './oidc-routes.js';
import { errorHandler } from '../middleware/error-handler.js';

function buildApp() {
  const app = express();
  app.use(cookieParser());
  app.use('/api/auth/oidc', oidcRoutes);
  app.use(errorHandler);
  return app;
}

function setCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

function findCookie(res: request.Response, name: string): string | undefined {
  return setCookies(res).find((c) => c.startsWith(`${name}=`));
}

describe('oidc routes', () => {
  const app = buildApp();

  beforeEach(() => {
    vi.clearAllMocks();
    testEnv.OIDC_POST_LOGOUT_REDIRECT_URI = 'https://app.example.com/login';
    mocks.isOidcEnabled.mockReturnValue(true);
    mocks.beginLogin.mockResolvedValue({
      authorizationUrl:
        'https://idp.example.com/realms/peoplevate/protocol/openid-connect/auth?x=1',
      transactionCookie: 'encrypted-transaction',
    });
  });

  describe('GET /api/auth/oidc/start', () => {
    it('redirects to the provider and stores the encrypted transaction in a Lax, path-scoped cookie', async () => {
      const res = await request(app).get('/api/auth/oidc/start?returnTo=/app/employees');

      expect(res.status).toBe(302);
      expect(res.headers.location).toBe(
        'https://idp.example.com/realms/peoplevate/protocol/openid-connect/auth?x=1',
      );
      expect(res.headers['cache-control']).toBe('no-store');
      expect(mocks.beginLogin).toHaveBeenCalledWith('/app/employees');

      const cookie = findCookie(res, 'oidc_tx');
      expect(cookie).toBeDefined();
      expect(cookie).toContain('oidc_tx=encrypted-transaction');
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain('Path=/api/auth/oidc');
      expect(cookie).toContain('Max-Age=600');
      // Not Secure under NODE_ENV=test; Secure is enforced in production.
      expect(cookie).not.toContain('Secure');
    });

    it('passes undefined returnTo when absent', async () => {
      await request(app).get('/api/auth/oidc/start');
      expect(mocks.beginLogin).toHaveBeenCalledWith(undefined);
    });

    it('ignores non-string returnTo values', async () => {
      await request(app).get('/api/auth/oidc/start?returnTo=/a&returnTo=/b');
      expect(mocks.beginLogin).toHaveBeenCalledWith(undefined);
    });

    it('sets Secure on cookies in production', async () => {
      testEnv.NODE_ENV = 'production';
      try {
        const res = await request(app).get('/api/auth/oidc/start');
        expect(findCookie(res, 'oidc_tx')).toContain('Secure');
      } finally {
        testEnv.NODE_ENV = 'test';
      }
    });

    it('returns 404 when OIDC is disabled', async () => {
      mocks.isOidcEnabled.mockReturnValue(false);
      const res = await request(app).get('/api/auth/oidc/start');
      expect(res.status).toBe(404);
      expect(mocks.beginLogin).not.toHaveBeenCalled();
    });

    it('redirects to the login page with sso_unavailable when the provider cannot be reached', async () => {
      mocks.beginLogin.mockRejectedValue(new mocks.OidcUnavailableError());
      const res = await request(app).get('/api/auth/oidc/start');
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('https://app.example.com/login?sso_error=sso_unavailable');
      expect(findCookie(res, 'oidc_tx')).toBeUndefined();
    });

    it('forwards unexpected errors to the error handler', async () => {
      mocks.beginLogin.mockRejectedValue(new Error('unexpected failure'));
      const res = await request(app).get('/api/auth/oidc/start');
      expect(res.status).toBe(500);
    });
  });

  describe('GET /api/auth/oidc/callback', () => {
    const sessionOutcome = {
      status: 'session' as const,
      refreshToken: 'local-refresh-token',
      returnTo: '/app/employees',
      user: {
        id: 'user-1',
        email: 'john@example.com',
        role: 'EMPLOYEE',
        employeeId: 'emp-1',
      },
    };

    it('issues the refresh cookie and redirects to the sanitized return path', async () => {
      mocks.completeLogin.mockResolvedValue(sessionOutcome);

      const res = await request(app)
        .get('/api/auth/oidc/callback?code=code-1&state=state-1&extra=ignored')
        .set('Cookie', 'oidc_tx=encrypted-transaction')
        .set('Host', 'evil.example.com');

      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('https://app.example.com/app/employees');
      expect(res.headers['cache-control']).toBe('no-store');

      const refresh = findCookie(res, 'refresh_token');
      expect(refresh).toContain('refresh_token=local-refresh-token');
      expect(refresh).toContain('HttpOnly');
      expect(refresh).toContain('SameSite=Strict');
      expect(refresh).toContain('Path=/api/auth');

      const cleared = findCookie(res, 'oidc_tx');
      expect(cleared).toContain('oidc_tx=;');
      expect(cleared).toContain('Path=/api/auth/oidc');

      const call = (mocks.completeLogin as Mock).mock.calls[0]![0] as {
        callbackUrl: URL;
        rawTransactionCookie: string | undefined;
        ipAddress: string | undefined;
      };
      // The callback URL is built from the configured redirect URI, never the
      // attacker-controlled Host header; only whitelisted params are copied.
      expect(call.callbackUrl.origin).toBe('https://app.example.com');
      expect(call.callbackUrl.pathname).toBe('/api/auth/oidc/callback');
      expect(call.callbackUrl.searchParams.get('code')).toBe('code-1');
      expect(call.callbackUrl.searchParams.get('state')).toBe('state-1');
      expect(call.callbackUrl.searchParams.has('extra')).toBe(false);
      expect(call.rawTransactionCookie).toBe('encrypted-transaction');
      expect(call.ipAddress).toBeDefined();
    });

    it('redirects to the login page with the error code and issues no session on failure', async () => {
      mocks.completeLogin.mockResolvedValue({ status: 'error', code: 'sso_no_account' });

      const res = await request(app)
        .get('/api/auth/oidc/callback?code=code-1&state=state-1')
        .set('Cookie', 'oidc_tx=encrypted-transaction');

      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('https://app.example.com/login?sso_error=sso_no_account');
      expect(findCookie(res, 'refresh_token')).toBeUndefined();
      expect(findCookie(res, 'oidc_tx')).toContain('oidc_tx=;');
    });

    it('falls back to CORS_ORIGIN/login for the error redirect when no post-logout URI is configured', async () => {
      testEnv.OIDC_POST_LOGOUT_REDIRECT_URI = undefined;
      mocks.completeLogin.mockResolvedValue({ status: 'error', code: 'sso_denied' });

      const res = await request(app).get('/api/auth/oidc/callback?state=bad');

      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('https://app.example.com/login?sso_error=sso_denied');
    });

    it('passes undefined when the transaction cookie is missing', async () => {
      mocks.completeLogin.mockResolvedValue({ status: 'error', code: 'sso_invalid_response' });

      await request(app).get('/api/auth/oidc/callback?code=x&state=y');

      const call = (mocks.completeLogin as Mock).mock.calls[0]![0] as {
        rawTransactionCookie: string | undefined;
      };
      expect(call.rawTransactionCookie).toBeUndefined();
    });

    it('redirects to sso_unavailable when OIDC is disabled', async () => {
      mocks.isOidcEnabled.mockReturnValue(false);

      const res = await request(app).get('/api/auth/oidc/callback?code=x&state=y');

      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('https://app.example.com/login?sso_error=sso_unavailable');
      expect(mocks.completeLogin).not.toHaveBeenCalled();
    });

    it('redirects to sso_unavailable on provider metadata failures', async () => {
      mocks.completeLogin.mockRejectedValue(new mocks.OidcUnavailableError());

      const res = await request(app)
        .get('/api/auth/oidc/callback?code=x&state=y')
        .set('Cookie', 'oidc_tx=encrypted-transaction');

      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('https://app.example.com/login?sso_error=sso_unavailable');
    });

    it('forwards unexpected errors to the error handler without issuing a session', async () => {
      mocks.completeLogin.mockRejectedValue(new Error('database down'));

      const res = await request(app)
        .get('/api/auth/oidc/callback?code=x&state=y')
        .set('Cookie', 'oidc_tx=encrypted-transaction');

      expect(res.status).toBe(500);
      expect(findCookie(res, 'refresh_token')).toBeUndefined();
    });
  });
});
