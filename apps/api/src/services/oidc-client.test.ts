import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignJWT, exportJWK, generateKeyPair, type JWK } from 'jose';

const testEnv = vi.hoisted(() => ({
  NODE_ENV: 'test',
  OIDC_ENABLED: true,
  OIDC_ISSUER_URL: '',
  OIDC_CLIENT_ID: 'peoplevate',
  OIDC_CLIENT_SECRET: 'client-secret',
  OIDC_REDIRECT_URI: 'https://app.example.com/api/auth/oidc/callback',
  OIDC_POST_LOGOUT_REDIRECT_URI: 'https://app.example.com/login',
  OIDC_SCOPES: 'openid profile email',
  OIDC_ROLES_CLAIM: 'groups',
  OIDC_ROLE_MAP: undefined as string | undefined,
  OIDC_LABEL: 'Sign in with Keycloak',
  OIDC_CLOCK_TOLERANCE_SEC: 60,
  FIELD_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long!',
}));

vi.mock('../config/env.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../config/env.js')>();
  return { ...actual, env: testEnv };
});

import * as oidcClient from './oidc-client.js';

const ISSUER_PATH = '/realms/peoplevate';

interface IssuedCode {
  challenge: string;
  nonce: string;
}

const issuerState = {
  metadataOverrides: {} as Record<string, unknown>,
  idTokenClaims: {} as Record<string, unknown>,
  codes: new Map<string, IssuedCode>(),
  tokenRequests: [] as URLSearchParams[],
  idTokenOptions: {} as { alg?: string; hmac?: boolean },
};

let server: Server;
let privateKey: Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
let publicJwk: JWK;
let issuerUrl: string;

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
  }
  return Buffer.concat(chunks).toString('utf8');
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function signIdToken(
  claims: Record<string, unknown>,
  options: { alg?: string; kid?: string; hmac?: boolean } = {},
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const merged = {
    iss: issuerUrl,
    aud: 'peoplevate',
    azp: 'peoplevate',
    sub: 'sub-1',
    iat: now,
    exp: now + 300,
    ...claims,
    ...issuerState.idTokenClaims,
  };
  if (options.hmac) {
    const secret = new TextEncoder().encode(testEnv.OIDC_CLIENT_SECRET);
    return new SignJWT(merged).setProtectedHeader({ alg: options.alg ?? 'HS256' }).sign(secret);
  }
  return new SignJWT(merged)
    .setProtectedHeader({ alg: options.alg ?? 'RS256', kid: options.kid ?? 'test-key' })
    .sign(privateKey);
}

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const pathname = url.pathname;

  if (req.method === 'GET' && pathname === `${ISSUER_PATH}/.well-known/openid-configuration`) {
    json(res, 200, {
      issuer: issuerUrl,
      authorization_endpoint: `${issuerUrl}/protocol/openid-connect/auth`,
      token_endpoint: `${issuerUrl}/protocol/openid-connect/token`,
      jwks_uri: `${issuerUrl}/protocol/openid-connect/certs`,
      end_session_endpoint: `${issuerUrl}/protocol/openid-connect/logout`,
      id_token_signing_alg_values_supported: ['RS256'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic'],
      response_types_supported: ['code'],
      subject_types_supported: ['public'],
      ...issuerState.metadataOverrides,
    });
    return;
  }

  if (req.method === 'GET' && pathname === `${ISSUER_PATH}/protocol/openid-connect/certs`) {
    json(res, 200, { keys: [publicJwk] });
    return;
  }

  if (req.method === 'POST' && pathname === `${ISSUER_PATH}/protocol/openid-connect/token`) {
    const body = new URLSearchParams(await readBody(req));
    issuerState.tokenRequests.push(body);
    const grantType = body.get('grant_type');

    if (grantType === 'authorization_code') {
      const code = body.get('code') ?? '';
      const issued = issuerState.codes.get(code);
      const verifier = body.get('code_verifier') ?? '';
      const computedChallenge = createHash('sha256').update(verifier).digest('base64url');
      if (
        !issued ||
        computedChallenge !== issued.challenge ||
        body.get('client_id') !== 'peoplevate' ||
        body.get('client_secret') !== 'client-secret' ||
        body.get('redirect_uri') !== testEnv.OIDC_REDIRECT_URI
      ) {
        json(res, 400, { error: 'invalid_grant', error_description: 'Invalid authorization code' });
        return;
      }
      const idToken = await signIdToken({ nonce: issued.nonce }, issuerState.idTokenOptions);
      issuerState.codes.delete(code);
      json(res, 200, {
        access_token: 'provider-access-token',
        token_type: 'Bearer',
        expires_in: 300,
        refresh_token: 'provider-refresh-token',
        id_token: idToken,
      });
      return;
    }

    if (grantType === 'refresh_token') {
      if (body.get('refresh_token') === 'provider-refresh-token') {
        json(res, 200, {
          access_token: 'new-provider-access-token',
          token_type: 'Bearer',
          expires_in: 300,
          refresh_token: 'rotated-provider-refresh-token',
        });
        return;
      }
      json(res, 400, { error: 'invalid_grant', error_description: 'Session not active' });
      return;
    }

    json(res, 400, { error: 'unsupported_grant_type' });
    return;
  }

  json(res, 404, { error: 'not_found' });
}

function tx(overrides: Partial<oidcClient.OidcTransaction> = {}): oidcClient.OidcTransaction {
  return {
    state: 'state-1',
    nonce: 'nonce-1',
    codeVerifier: 'verifier-1',
    returnTo: '/app',
    issuedAt: Date.now(),
    ...overrides,
  };
}

/** Registers the code that the fake token endpoint will accept for a transaction. */
function registerCode(code: string, transaction: oidcClient.OidcTransaction): void {
  const challenge = createHash('sha256').update(transaction.codeVerifier).digest('base64url');
  issuerState.codes.set(code, { challenge, nonce: transaction.nonce });
}

describe('oidc-client against a real local fake issuer', () => {
  beforeAll(async () => {
    const pair = await generateKeyPair('RS256', { extractable: true });
    privateKey = pair.privateKey;
    publicJwk = { ...(await exportJWK(pair.publicKey)), kid: 'test-key', alg: 'RS256', use: 'sig' };

    server = createServer((req, res) => {
      void handleRequest(req, res).catch((err: unknown) => {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: String(err) }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    issuerUrl = `http://127.0.0.1:${port}${ISSUER_PATH}`;
    testEnv.OIDC_ISSUER_URL = issuerUrl;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  });

  beforeEach(() => {
    testEnv.NODE_ENV = 'test';
    testEnv.OIDC_ISSUER_URL = issuerUrl;
    testEnv.OIDC_POST_LOGOUT_REDIRECT_URI = 'https://app.example.com/login';
    issuerState.metadataOverrides = {};
    issuerState.idTokenClaims = {};
    issuerState.codes.clear();
    issuerState.tokenRequests = [];
    issuerState.idTokenOptions = {};
    oidcClient.resetOidcClientCache();
  });

  it('builds an authorization-code + PKCE S256 authorization URL', async () => {
    const transaction = tx();
    const href = await oidcClient.buildAuthorizationUrl(transaction);
    const url = new URL(href);

    expect(`${url.origin}${url.pathname}`).toBe(`${issuerUrl}/protocol/openid-connect/auth`);
    expect(url.searchParams.get('client_id')).toBe('peoplevate');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toBe('openid profile email');
    expect(url.searchParams.get('redirect_uri')).toBe(testEnv.OIDC_REDIRECT_URI);
    expect(url.searchParams.get('state')).toBe('state-1');
    expect(url.searchParams.get('nonce')).toBe('nonce-1');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    const expectedChallenge = createHash('sha256')
      .update(transaction.codeVerifier)
      .digest('base64url');
    expect(url.searchParams.get('code_challenge')).toBe(expectedChallenge);
  });

  it('exchanges the code (with PKCE) and returns the verified identity and refresh token', async () => {
    const transaction = tx();
    registerCode('good-code', transaction);
    issuerState.idTokenClaims = {
      email: 'john@example.com',
      email_verified: true,
      groups: ['pv-managers'],
    };

    const callback = new URL(testEnv.OIDC_REDIRECT_URI);
    callback.searchParams.set('code', 'good-code');
    callback.searchParams.set('state', transaction.state);

    const result = await oidcClient.exchangeCode(callback, transaction);

    expect(result.identity.sub).toBe('sub-1');
    expect(result.identity.email).toBe('john@example.com');
    expect(result.identity.emailVerified).toBe(true);
    expect(result.identity.claims.groups).toEqual(['pv-managers']);
    expect(result.refreshToken).toBe('provider-refresh-token');
    // The token endpoint saw the PKCE verifier and client credentials.
    const tokenRequest = issuerState.tokenRequests[0]!;
    expect(tokenRequest.get('code_verifier')).toBe('verifier-1');
    expect(tokenRequest.get('client_secret')).toBe('client-secret');
  });

  it('rejects a mismatched nonce', async () => {
    const transaction = tx({ nonce: 'expected-nonce' });
    registerCode('code-1', transaction);
    issuerState.idTokenClaims = { nonce: 'different-nonce' };

    const callback = new URL(testEnv.OIDC_REDIRECT_URI);
    callback.searchParams.set('code', 'code-1');
    callback.searchParams.set('state', transaction.state);

    await expect(oidcClient.exchangeCode(callback, transaction)).rejects.toThrow();
  });

  it('rejects a mismatched state', async () => {
    const transaction = tx();
    registerCode('code-1', transaction);

    const callback = new URL(testEnv.OIDC_REDIRECT_URI);
    callback.searchParams.set('code', 'code-1');
    callback.searchParams.set('state', 'other-state');

    await expect(oidcClient.exchangeCode(callback, transaction)).rejects.toThrow();
  });

  it('rejects an ID token for another audience', async () => {
    const transaction = tx();
    registerCode('code-1', transaction);
    issuerState.idTokenClaims = { aud: 'another-client' };

    const callback = new URL(testEnv.OIDC_REDIRECT_URI);
    callback.searchParams.set('code', 'code-1');
    callback.searchParams.set('state', transaction.state);

    await expect(oidcClient.exchangeCode(callback, transaction)).rejects.toThrow();
  });

  it('rejects an ID token from another issuer', async () => {
    const transaction = tx();
    registerCode('code-1', transaction);
    issuerState.idTokenClaims = { iss: 'https://evil.example.com/realms/peoplevate' };

    const callback = new URL(testEnv.OIDC_REDIRECT_URI);
    callback.searchParams.set('code', 'code-1');
    callback.searchParams.set('state', transaction.state);

    await expect(oidcClient.exchangeCode(callback, transaction)).rejects.toThrow();
  });

  it('rejects an expired ID token', async () => {
    const transaction = tx();
    registerCode('code-1', transaction);
    issuerState.idTokenClaims = { exp: Math.floor(Date.now() / 1000) - 600 };

    const callback = new URL(testEnv.OIDC_REDIRECT_URI);
    callback.searchParams.set('code', 'code-1');
    callback.searchParams.set('state', transaction.state);

    await expect(oidcClient.exchangeCode(callback, transaction)).rejects.toThrow();
  });

  it('rejects a provider that only advertises an unsupported signing algorithm', async () => {
    issuerState.metadataOverrides = { id_token_signing_alg_values_supported: ['HS256'] };
    await expect(oidcClient.buildAuthorizationUrl(tx())).rejects.toBeInstanceOf(
      oidcClient.OidcUnavailableError,
    );
  });

  it('uses an allowlisted algorithm when the provider advertises extra algorithms', async () => {
    // Real providers (Keycloak) advertise HS* alongside asymmetric algorithms.
    const transaction = tx();
    registerCode('code-1', transaction);
    issuerState.metadataOverrides = {
      id_token_signing_alg_values_supported: ['RS256', 'HS256'],
    };

    const callback = new URL(testEnv.OIDC_REDIRECT_URI);
    callback.searchParams.set('code', 'code-1');
    callback.searchParams.set('state', transaction.state);
    issuerState.idTokenClaims = { email: 'john@example.com', email_verified: true };

    const result = await oidcClient.exchangeCode(callback, transaction);
    expect(result.identity.email).toBe('john@example.com');
  });

  it('rejects an ID token signed with an algorithm outside the allowlist', async () => {
    const transaction = tx();
    registerCode('code-1', transaction);
    // The provider both advertises and signs with HS256 (client secret).
    issuerState.metadataOverrides = {
      id_token_signing_alg_values_supported: ['RS256', 'HS256'],
    };
    issuerState.idTokenOptions = { alg: 'HS256', hmac: true };

    const callback = new URL(testEnv.OIDC_REDIRECT_URI);
    callback.searchParams.set('code', 'code-1');
    callback.searchParams.set('state', transaction.state);

    await expect(oidcClient.exchangeCode(callback, transaction)).rejects.toThrow(
      /unsupported signing algorithm/,
    );
  });

  it('rejects a provider that advertises the none algorithm', async () => {
    issuerState.metadataOverrides = { id_token_signing_alg_values_supported: ['none'] };
    await expect(oidcClient.buildAuthorizationUrl(tx())).rejects.toBeInstanceOf(
      oidcClient.OidcUnavailableError,
    );
  });

  it('rejects discovery metadata whose endpoints leave the issuer origin', async () => {
    issuerState.metadataOverrides = {
      token_endpoint: 'http://127.0.0.1:1/realms/peoplevate/protocol/openid-connect/token',
    };
    await expect(oidcClient.buildAuthorizationUrl(tx())).rejects.toBeInstanceOf(
      oidcClient.OidcUnavailableError,
    );
  });

  it('rejects discovery metadata with a different issuer', async () => {
    issuerState.metadataOverrides = { issuer: 'https://other.example.com/realms/peoplevate' };
    await expect(oidcClient.buildAuthorizationUrl(tx())).rejects.toBeInstanceOf(
      oidcClient.OidcUnavailableError,
    );
  });

  it('rejects a provider that does not support PKCE S256', async () => {
    issuerState.metadataOverrides = { code_challenge_methods_supported: ['plain'] };
    await expect(oidcClient.buildAuthorizationUrl(tx())).rejects.toBeInstanceOf(
      oidcClient.OidcUnavailableError,
    );
  });

  it('maps discovery failures to OidcUnavailableError', async () => {
    testEnv.OIDC_ISSUER_URL = `${issuerUrl}/missing`;
    await expect(oidcClient.buildAuthorizationUrl(tx())).rejects.toBeInstanceOf(
      oidcClient.OidcUnavailableError,
    );
    // The failure cooldown keeps a repeated call from hitting the provider again.
    await expect(oidcClient.buildAuthorizationUrl(tx())).rejects.toBeInstanceOf(
      oidcClient.OidcUnavailableError,
    );
  });

  it('refuses plain http issuer in production', async () => {
    testEnv.NODE_ENV = 'production';
    await expect(oidcClient.buildAuthorizationUrl(tx())).rejects.toBeInstanceOf(
      oidcClient.OidcUnavailableError,
    );
  });

  it('redeems a provider refresh token and returns the rotated value', async () => {
    const result = await oidcClient.refreshProviderToken('provider-refresh-token');
    expect(result.refreshToken).toBe('rotated-provider-refresh-token');
  });

  it('throws when the provider rejects the refresh token', async () => {
    await expect(oidcClient.refreshProviderToken('revoked-provider-refresh')).rejects.toThrow();
  });

  it('builds the end-session URL with client_id and post-logout redirect', async () => {
    const href = await oidcClient.buildEndSessionUrl();
    const url = new URL(href);
    expect(`${url.origin}${url.pathname}`).toBe(`${issuerUrl}/protocol/openid-connect/logout`);
    expect(url.searchParams.get('client_id')).toBe('peoplevate');
    expect(url.searchParams.get('post_logout_redirect_uri')).toBe('https://app.example.com/login');
  });

  it('throws OidcUnavailableError when the provider has no end-session endpoint', async () => {
    issuerState.metadataOverrides = { end_session_endpoint: undefined };
    oidcClient.resetOidcClientCache();
    await expect(oidcClient.buildEndSessionUrl()).rejects.toBeInstanceOf(
      oidcClient.OidcUnavailableError,
    );
  });
});
