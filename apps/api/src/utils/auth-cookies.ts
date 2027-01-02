import type { CookieOptions, Request, Response } from 'express';
import { env } from '../config/env.js';

/**
 * Name of the httpOnly cookie carrying the refresh token. The token is never
 * exposed to client-side JavaScript (XSS mitigation; see CodeQL alert #12).
 */
export const REFRESH_TOKEN_COOKIE = 'refresh_token';

/**
 * Name of the short-lived httpOnly cookie carrying the encrypted OIDC login
 * transaction (state, nonce, PKCE verifier, returnTo). Bound to the callback
 * path only and cleared by the callback on first use.
 */
export const OIDC_TX_COOKIE = 'oidc_tx';

/** Path the OIDC transaction cookie is scoped to (start + callback). */
export const OIDC_TX_COOKIE_PATH = '/api/auth/oidc';

/** Lifetime of a pending OIDC login transaction. */
export const OIDC_TX_MAX_AGE_MS = 10 * 60 * 1000;

/**
 * Parses a JWT-style duration string (e.g. "15m", "7d") into milliseconds.
 * Used to keep the refresh-token cookie lifetime aligned with the token's
 * `exp` claim from JWT_REFRESH_EXPIRES_IN.
 */
export function durationToMs(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration.trim());
  if (!match) return 7 * 24 * 60 * 60 * 1000; // fall back to 7 days
  const value = Number(match[1]);
  switch (match[2]) {
    case 's':
      return value * 1000;
    case 'm':
      return value * 60 * 1000;
    case 'h':
      return value * 60 * 60 * 1000;
    default:
      return value * 24 * 60 * 60 * 1000; // 'd'
  }
}

/** Cookie options for the refresh token. Shared by set and clear calls. */
export function refreshTokenCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: env.NODE_ENV === 'production',
    path: '/api/auth',
    maxAge: durationToMs(env.JWT_REFRESH_EXPIRES_IN),
  };
}

/** Send the refresh token to the client exclusively via an httpOnly cookie. */
export function setRefreshTokenCookie(res: Response, refreshToken: string): void {
  res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, refreshTokenCookieOptions());
}

/** Clear the refresh token cookie using the same options it was set with. */
export function clearRefreshTokenCookie(res: Response): void {
  res.clearCookie(REFRESH_TOKEN_COOKIE, refreshTokenCookieOptions());
}

/** Read a string cookie from the request, or undefined when absent/non-string. */
export function getCookie(req: Request, name: string): string | undefined {
  // `cookie-parser` types `req.cookies` as `any`; narrow before returning.
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[name];
  return typeof value === 'string' ? value : undefined;
}

/** Read the refresh token from the httpOnly cookie (or undefined when absent). */
export function getRefreshTokenFromRequest(req: Request): string | undefined {
  return getCookie(req, REFRESH_TOKEN_COOKIE);
}

/**
 * Cookie options for the OIDC login transaction.
 *
 * `SameSite=Lax` is required: the callback is a top-level GET navigation coming
 * from the identity provider, and a `Strict` cookie would not be sent on it.
 * The cookie is scoped to the OIDC route subtree so it never accompanies other
 * API requests, and its payload is AES-GCM encrypted, so Lax does not weaken
 * its confidentiality or integrity.
 */
export function oidcTxCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: OIDC_TX_COOKIE_PATH,
    maxAge: OIDC_TX_MAX_AGE_MS,
  };
}

/** Store the encrypted OIDC transaction in its short-lived cookie. */
export function setOidcTxCookie(res: Response, encryptedTransaction: string): void {
  res.cookie(OIDC_TX_COOKIE, encryptedTransaction, oidcTxCookieOptions());
}

/** Clear the OIDC transaction cookie (single-use callback). */
export function clearOidcTxCookie(res: Response): void {
  res.clearCookie(OIDC_TX_COOKIE, oidcTxCookieOptions());
}

/** Read the encrypted OIDC transaction cookie from the request. */
export function getOidcTxCookie(req: Request): string | undefined {
  return getCookie(req, OIDC_TX_COOKIE);
}
