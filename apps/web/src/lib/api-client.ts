import { config } from './config';
import { authStorage } from './auth-storage';

/**
 * Thrown when the backend responds with an error (4xx/5xx).
 */
export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  /** If true, body is JSON-encoded. Defaults to true for non-GET requests. */
  json?: boolean;
  body?: unknown;
  /** Set to false to skip attaching the Authorization header. */
  auth?: boolean;
}

/**
 * Called once a session can no longer be refreshed (e.g. the access token is
 * expired AND the refresh token is invalid/expired). The auth layer registers
 * this so it can clear the session and redirect the user to the login page.
 */
let onSessionExpired: (() => void) | null = null;
export function registerSessionExpiredHandler(handler: (() => void) | null): void {
  onSessionExpired = handler;
}

/** Refresh this long before the access token actually expires. */
const REFRESH_LEEWAY_MS = 60_000;
/** Minimum gap between proactive refresh attempts while a token is near expiry. */
const PROACTIVE_REFRESH_RETRY_MS = 10_000;

/**
 * Read the `exp` claim of a JWT access token. Returns null for tokens that are
 * not decodable (opaque values, mocks) so callers can skip proactive refresh.
 */
function getTokenExpiryMs(token: string): number | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as { exp?: unknown };
    return typeof claims.exp === 'number' ? claims.exp * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * Minimal fetch wrapper for the backend API.
 *
 * - Prefixes every URL with `config.apiBase` (same-origin '' in dev; the Vite
 *   dev proxy rewrites '/api' to the backend).
 * - Attaches `Authorization: Bearer <accessToken>` when an access token exists.
 * - Sends cookies with every request (`credentials: 'include'`) so the
 *   httpOnly refresh-token cookie set by the backend accompanies auth calls.
 * - JSON-encodes/decodes payloads and normalizes errors into {@link ApiError}.
 */
/**
 * Perform a single request with automatic access-token refresh.
 *
 * On a 401 response, we try to refresh the access token once (using the
 * httpOnly refresh-token cookie — no token material is stored client-side)
 * and then retry the original request with the new token. Concurrent refreshes
 * are coalesced, because the server rotates (and revokes) the presented token:
 * two parallel refresh calls would make the second one fail even though the
 * session is perfectly valid.
 *
 * The session is only ended when the refresh endpoint answers `401` (invalid or
 * expired refresh token). Transient failures — `5xx`, rate limiting, network
 * errors — are surfaced as errors instead, so a brief backend hiccup never
 * signs the user out mid-navigation.
 *
 * The refresh call itself (`auth: false`) is excluded from this logic to avoid
 * infinite recursion.
 */
async function requestWithRetry<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { json = true, body, auth = true, headers, ...rest } = options;

  const buildFetch = (): Promise<Response> => {
    const requestHeaders = new Headers(headers);
    const accessToken = auth ? authStorage.getAccessToken() : null;
    if (accessToken) {
      requestHeaders.set('Authorization', `Bearer ${accessToken}`);
    }

    let requestBody: BodyInit | undefined;
    if (body !== undefined) {
      if (json) {
        requestHeaders.set('Content-Type', 'application/json');
        requestBody = JSON.stringify(body);
      } else {
        requestBody = body as BodyInit;
      }
    }

    return fetch(`${config.apiBase}${path}`, {
      ...rest,
      credentials: 'include',
      headers: requestHeaders,
      body: requestBody ?? null,
    });
  };

  if (auth) await refreshIfExpiringSoon();

  const tokenUsed = auth ? authStorage.getAccessToken() : null;

  let res: Response;
  try {
    res = await buildFetch();
  } catch {
    throw new ApiError(0, 'Unable to reach the server. Is the backend running?');
  }

  // A 401 from a non-auth request (e.g. login) means the credentials
  // themselves are rejected — do not attempt to refresh in that case. Mock mode
  // has no real session: a 401 there means a missing MSW handler fell through
  // to the backend, so it must never clear the signed-in demo user.
  if (res.status === 401 && auth && !config.useMock) {
    // Another request may have rotated the token while this one was in flight.
    // Retrying with it avoids a redundant rotation (and a spurious sign-out).
    const latest = authStorage.getAccessToken();
    if (latest && latest !== tokenUsed) {
      try {
        res = await buildFetch();
      } catch {
        throw new ApiError(0, 'Unable to reach the server. Is the backend running?');
      }
    } else {
      const refreshed = await tryRefresh();
      if (refreshed) {
        // Retry the original request once with the new access token.
        try {
          res = await buildFetch();
        } catch {
          throw new ApiError(0, 'Unable to reach the server. Is the backend running?');
        }
      } else {
        // The refresh token itself was rejected — the session is over.
        onSessionExpired?.();
        throw await toApiError(res);
      }
    }
  }

  if (res.status === 204) return undefined as T;

  const data = await parseBody(res);
  if (!res.ok) {
    throw await toApiError(res, data);
  }

  return data as T;
}

/**
 * In-flight refresh shared by every caller, so a burst of 401s rotates the
 * refresh token exactly once instead of racing against the server's rotation
 * (the second concurrent call would present an already-revoked token).
 */
let inFlightRefresh: Promise<boolean> | null = null;

/** Refresh the access token using the httpOnly refresh-token cookie. */
function tryRefresh(): Promise<boolean> {
  inFlightRefresh ??= performRefresh().finally(() => {
    inFlightRefresh = null;
  });
  return inFlightRefresh;
}

async function performRefresh(): Promise<boolean> {
  let res: Response;
  try {
    // No body: the backend reads the refresh token from its httpOnly cookie.
    res = await fetch(`${config.apiBase}/api/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // Network failure — the session may still be valid, so do not clear it.
    throw new ApiError(0, 'Unable to reach the server. Is the backend running?');
  }

  // Only a rejected refresh token ends the session. A 5xx or 429 means the
  // server could not answer right now; signing the user out would be a bug.
  if (res.status === 401) {
    authStorage.clear();
    return false;
  }
  if (!res.ok) {
    throw new ApiError(res.status, 'Could not refresh the session. Please retry.');
  }

  const data = (await res.json()) as { accessToken: string; user?: unknown };
  authStorage.setSession(data.accessToken, data.user ?? authStorage.getSessionUser());
  return true;
}

/** Timestamp before which proactive refresh attempts are skipped after a failure. */
let proactiveRefreshBlockedUntil = 0;

/**
 * Refresh shortly before the access token expires so normal navigation rarely
 * starts with an already-expired token. Failures are ignored here: the 401
 * path above still handles them with full session semantics.
 */
async function refreshIfExpiringSoon(): Promise<void> {
  const token = authStorage.getAccessToken();
  if (!token) return;
  const expiresAt = getTokenExpiryMs(token);
  if (expiresAt === null || expiresAt - Date.now() > REFRESH_LEEWAY_MS) return;
  if (Date.now() < proactiveRefreshBlockedUntil) return;

  proactiveRefreshBlockedUntil = Date.now() + PROACTIVE_REFRESH_RETRY_MS;
  try {
    await tryRefresh();
  } catch {
    // Transient failure — keep the current token and let the request proceed.
  }
}

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function toApiError(res: Response, parsed?: unknown): Promise<ApiError> {
  const data = parsed ?? (await parseBody(res).catch(() => null));
  const message =
    (data && typeof data === 'object' && 'error' in data ? String(data.error) : res.statusText) ||
    `Request failed (${res.status})`;
  return new ApiError(res.status, message);
}

/** @internal convenience entrypoint for {@link requestWithRetry}. */
export async function apiRequest<T = unknown>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  return requestWithRetry<T>(path, options);
}

/** Convenience helpers */
export const api = {
  get: <T = unknown>(path: string, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'GET' }),
  post: <T = unknown>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'POST', body }),
  put: <T = unknown>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'PUT', body }),
  patch: <T = unknown>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'PATCH', body }),
  del: <T = unknown>(path: string, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'DELETE' }),
};
