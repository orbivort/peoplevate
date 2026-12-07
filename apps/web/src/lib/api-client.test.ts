import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const authStorage = vi.hoisted(() => {
  const state = {
    accessToken: 'acc' as string | null,
    storedUser: null as unknown,
  };
  return {
    state,
    getAccessToken: vi.fn(() => state.accessToken),
    getSessionUser: vi.fn(() => state.storedUser),
    clear: vi.fn(() => {
      state.accessToken = null;
      state.storedUser = null;
    }),
    setSession: vi.fn((accessToken: string, user: unknown) => {
      state.accessToken = accessToken;
      state.storedUser = user;
    }),
  };
});

vi.mock('@/lib/auth-storage', () => ({
  authStorage,
}));

import { api, registerSessionExpiredHandler } from './api-client';
import { config } from './config';

/**
 * `config` is exported `as const`, so the flag is readonly at the type level.
 * These tests exercise the real-backend auth path, so mock mode is switched off
 * and restored after each test.
 */
function setUseMock(value: boolean) {
  Object.defineProperty(config, 'useMock', { value, configurable: true });
}

describe('api-client', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const originalUseMock = config.useMock;

  beforeEach(() => {
    vi.clearAllMocks();
    setUseMock(false);
    authStorage.state.accessToken = 'acc';
    authStorage.state.storedUser = null;
    fetchMock = vi.fn();
    Object.defineProperty(globalThis, 'fetch', {
      value: fetchMock,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    setUseMock(originalUseMock);
    registerSessionExpiredHandler(null);
    vi.restoreAllMocks();
  });

  async function okJson(body: unknown, status = 200) {
    const text = JSON.stringify(body);
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
      text: async () => text,
    } as Response;
  }

  /** Build a JWT-shaped access token whose `exp` claim is `ms` from now. */
  function tokenExpiringIn(ms: number): string {
    const encode = (value: unknown) =>
      btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const exp = Math.floor((Date.now() + ms) / 1000);
    return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ exp })}.sig`;
  }

  function authorizationOf(init?: RequestInit): string | null {
    return new Headers(init?.headers).get('Authorization');
  }

  it('sends authenticated GET with default headers', async () => {
    fetchMock.mockResolvedValue(await okJson({ ok: true }));
    await api.get('/api/x');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/x');
    expect(opts.method).toBe('GET');
    expect(opts.headers.get('Authorization')).toBe('Bearer acc');
  });

  it('sends cookies with every request so the refresh-token cookie flows', async () => {
    fetchMock.mockResolvedValue(await okJson({}));
    await api.get('/api/x');
    const [, opts] = fetchMock.mock.calls[0]!;
    expect(opts.credentials).toBe('include');
  });

  it('omits auth header when auth:false', async () => {
    fetchMock.mockResolvedValue(await okJson({}));
    await api.get('/api/public', { auth: false });
    const [, opts] = fetchMock.mock.calls[0]!;
    expect(opts.headers.get('Authorization')).toBeNull();
  });

  it('serializes JSON bodies for post/put/patch', async () => {
    fetchMock.mockResolvedValue(await okJson({ id: 1 }));
    await api.post('/api/y', { a: 1 });
    await api.put('/api/y', { b: 2 });
    await api.patch('/api/y', { c: 3 });
    const methods = fetchMock.mock.calls.map((c) => c[1].method);
    expect(methods).toEqual(['POST', 'PUT', 'PATCH']);
    fetchMock.mock.calls.forEach((c) => {
      expect(JSON.parse(c[1].body)).toBeTruthy();
    });
  });

  it('supports no-body methods (DELETE)', async () => {
    fetchMock.mockResolvedValue(await okJson({}));
    await api.del('/api/z/1');
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/z/1');
    expect(fetchMock.mock.calls[0]![1].method).toBe('DELETE');
  });

  it('parses JSON error responses into an Error with details', async () => {
    fetchMock.mockResolvedValue(await okJson({ error: 'bad', details: { f: 'req' } }, 400));
    await expect(api.get('/api/err')).rejects.toThrow('bad');
  });

  it('retries on 401 once after a successful cookie-based refresh', async () => {
    const fail = await okJson({ error: 'unauthorized' }, 401);
    const refreshOk = await okJson({ accessToken: 'new-access', user: { id: 'u1' } });
    const success = await okJson({ ok: true });
    // Call order: main (401) -> refresh (200) -> retry main (success).
    fetchMock
      .mockResolvedValueOnce(fail)
      .mockResolvedValueOnce(refreshOk)
      .mockResolvedValueOnce(success);
    const result = await api.get('/api/sec');
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // The refresh call is a bodyless POST that relies on the httpOnly cookie.
    const [refreshUrl, refreshOpts] = fetchMock.mock.calls[1]!;
    expect(String(refreshUrl)).toContain('/api/auth/refresh');
    expect(refreshOpts.method).toBe('POST');
    expect(refreshOpts.body).toBeUndefined();
    expect(refreshOpts.credentials).toBe('include');

    expect(fetchMock.mock.calls[2]![1].headers.get('Authorization')).toBe('Bearer new-access');
    expect(result).toEqual({ ok: true });
    expect(authStorage.setSession).toHaveBeenCalledWith('new-access', { id: 'u1' });
  });

  it('throws when the refresh fails (invalid/expired cookie)', async () => {
    authStorage.state.accessToken = null;
    fetchMock.mockResolvedValue(await okJson({ error: 'unauthorized' }, 401));
    await expect(api.get('/api/sec')).rejects.toThrow('unauthorized');
  });

  it('throws when a non-JSON error body is returned', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error('not json');
      },
      text: async () => 'Internal Server Error',
    });
    await expect(api.get('/api/boom')).rejects.toThrow('Request failed');
  });

  it('clears the in-memory session when refresh returns 401', async () => {
    authStorage.state.accessToken = 'a';
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('/auth/refresh')) {
        return okJson({ error: 'invalid' }, 401);
      }
      return okJson({ error: 'unauthorized' }, 401);
    });
    await expect(api.get('/api/sec')).rejects.toThrow();
    expect(authStorage.clear).toHaveBeenCalled();
  });

  it('coalesces concurrent 401s into a single refresh call', async () => {
    let refreshCalls = 0;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/auth/refresh')) {
        refreshCalls += 1;
        return okJson({ accessToken: 'new-access' });
      }
      return authorizationOf(init) === 'Bearer new-access'
        ? okJson({ ok: true })
        : okJson({ error: 'unauthorized' }, 401);
    });

    const results = await Promise.all([
      api.get<{ ok: boolean }>('/api/a'),
      api.get<{ ok: boolean }>('/api/b'),
      api.get<{ ok: boolean }>('/api/c'),
    ]);

    // Token rotation is single-use: more than one refresh would invalidate it.
    expect(refreshCalls).toBe(1);
    expect(results).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(authStorage.clear).not.toHaveBeenCalled();
  });

  it('keeps the session when the refresh endpoint fails transiently', async () => {
    const onExpired = vi.fn();
    registerSessionExpiredHandler(onExpired);
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('/auth/refresh')) {
        return okJson({ error: 'upstream unavailable' }, 503);
      }
      return okJson({ error: 'unauthorized' }, 401);
    });

    await expect(api.get('/api/sec')).rejects.toThrow('Could not refresh the session');
    expect(authStorage.clear).not.toHaveBeenCalled();
    expect(onExpired).not.toHaveBeenCalled();
    expect(authStorage.state.accessToken).toBe('acc');
  });

  it('retries with a token refreshed by another request instead of signing out', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (authorizationOf(init) === 'Bearer acc') {
        // Simulate a concurrent refresh completing while this request is in flight.
        authStorage.state.accessToken = 'new-access';
        return okJson({ error: 'unauthorized' }, 401);
      }
      return okJson({ ok: true });
    });

    await expect(api.get('/api/sec')).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(authStorage.clear).not.toHaveBeenCalled();
  });

  it('refreshes proactively when the access token is about to expire', async () => {
    authStorage.state.accessToken = tokenExpiringIn(10_000);
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/auth/refresh')) {
        return okJson({ accessToken: 'fresh-access' });
      }
      return authorizationOf(init) === 'Bearer fresh-access'
        ? okJson({ ok: true })
        : okJson({ error: 'unauthorized' }, 401);
    });

    await expect(api.get('/api/sec')).resolves.toEqual({ ok: true });
    expect(String(fetchMock.mock.calls[0]![0])).toContain('/api/auth/refresh');
    expect(authorizationOf(fetchMock.mock.calls[1]![1])).toBe('Bearer fresh-access');
  });

  it('never ends the session on a 401 while running in mock mode', async () => {
    // Mock mode has no real session: a request that falls through to the
    // backend (missing MSW handler) must not sign the demo user out.
    setUseMock(true);
    const onExpired = vi.fn();
    registerSessionExpiredHandler(onExpired);
    fetchMock.mockResolvedValue(await okJson({ error: 'No token provided' }, 401));

    await expect(api.get('/api/consent')).rejects.toThrow('No token provided');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(authStorage.clear).not.toHaveBeenCalled();
    expect(onExpired).not.toHaveBeenCalled();
  });
});
