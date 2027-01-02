import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { env } from '../config/env.js';
import { loginRateLimiter } from '../middleware/rate-limiter.js';
import {
  clearOidcTxCookie,
  getOidcTxCookie,
  setOidcTxCookie,
  setRefreshTokenCookie,
} from '../utils/auth-cookies.js';
import { OidcUnavailableError } from '../services/oidc-client.js';
import * as oidcService from '../services/oidc-service.js';

export const oidcRoutes: Router = Router();

/** Query parameters copied from the callback request into the token exchange URL. */
const CALLBACK_QUERY_PARAMS = [
  'code',
  'state',
  'error',
  'error_description',
  'iss',
  'session_state',
  'scope',
] as const;

/**
 * SPA login destination used for error redirects. Uses the configured
 * post-logout redirect URI (the login page) when present so sub-path
 * deployments keep their prefix; otherwise `<CORS_ORIGIN>/login`.
 */
function spaLoginUrl(errorCode?: string): string {
  const base = env.OIDC_POST_LOGOUT_REDIRECT_URI
    ? new URL(env.OIDC_POST_LOGOUT_REDIRECT_URI)
    : new URL('/login', env.CORS_ORIGIN);
  if (errorCode) {
    base.searchParams.set('sso_error', errorCode);
  }
  return base.toString();
}

/**
 * Builds the callback URL handed to openid-client from the configured redirect
 * URI plus a whitelist of authorization-response parameters. The request Host
 * header is never used, so it cannot influence the token-exchange redirect_uri.
 */
function buildCallbackUrl(req: Request): URL {
  if (!env.OIDC_REDIRECT_URI) {
    throw new OidcUnavailableError('OIDC is not configured');
  }
  const url = new URL(env.OIDC_REDIRECT_URI);
  for (const key of CALLBACK_QUERY_PARAMS) {
    const value = req.query[key];
    if (typeof value === 'string') {
      url.searchParams.set(key, value);
    }
  }
  return url;
}

oidcRoutes.get(
  '/start',
  loginRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!oidcService.isOidcEnabled()) {
        res.status(404).json({ error: 'Single sign-on is not enabled' });
        return;
      }
      const returnTo = typeof req.query.returnTo === 'string' ? req.query.returnTo : undefined;
      const { authorizationUrl, transactionCookie } = await oidcService.beginLogin(returnTo);
      setOidcTxCookie(res, transactionCookie);
      res.set('Cache-Control', 'no-store');
      res.redirect(302, authorizationUrl);
    } catch (err) {
      if (err instanceof OidcUnavailableError) {
        res.redirect(302, spaLoginUrl('sso_unavailable'));
        return;
      }
      next(err);
    }
  },
);

oidcRoutes.get('/callback', async (req: Request, res: Response, next: NextFunction) => {
  try {
    // The transaction is single-use: clear it on every outcome.
    const rawTransactionCookie = getOidcTxCookie(req);
    clearOidcTxCookie(res);
    res.set('Cache-Control', 'no-store');

    if (!oidcService.isOidcEnabled()) {
      res.redirect(302, spaLoginUrl('sso_unavailable'));
      return;
    }

    const outcome = await oidcService.completeLogin({
      callbackUrl: buildCallbackUrl(req),
      rawTransactionCookie,
      ipAddress: req.ip,
    });

    if (outcome.status === 'error') {
      res.redirect(302, spaLoginUrl(outcome.code));
      return;
    }

    setRefreshTokenCookie(res, outcome.refreshToken);
    res.redirect(302, new URL(outcome.returnTo, env.CORS_ORIGIN).toString());
  } catch (err) {
    if (err instanceof OidcUnavailableError) {
      res.redirect(302, spaLoginUrl('sso_unavailable'));
      return;
    }
    next(err);
  }
});
