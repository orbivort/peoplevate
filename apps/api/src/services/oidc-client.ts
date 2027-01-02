import * as client from 'openid-client';
import { env } from '../config/env.js';

/**
 * Raised when the identity provider cannot be reached or its metadata is
 * unusable (misconfiguration, discovery failure, invalid endpoints). Distinct
 * from protocol rejections so the callback can report `sso_unavailable`
 * instead of `sso_invalid_response`.
 */
export class OidcUnavailableError extends Error {
  constructor(message = 'The identity provider is currently unavailable') {
    super(message);
    this.name = 'OidcUnavailableError';
  }
}

/** Pending login transaction persisted (encrypted) in the short-lived cookie. */
export interface OidcTransaction {
  state: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
  /** Epoch milliseconds when the authorization URL was issued. */
  issuedAt: number;
}

/** Verified ID token claims returned after a successful code exchange. */
export interface VerifiedIdentity {
  sub: string;
  email: string | undefined;
  emailVerified: boolean;
  claims: Readonly<Record<string, unknown>>;
}

/** Token endpoint result after redeeming the authorization code. */
export interface OidcLoginResult {
  identity: VerifiedIdentity;
  /** Provider refresh token, if the provider issued one. */
  refreshToken: string | undefined;
}

/** Result of a provider refresh-token grant. */
export interface ProviderRefreshResult {
  refreshToken: string | undefined;
}

/**
 * Only asymmetric signature algorithms are accepted for ID tokens. `none` and
 * HMAC (`HS*`) algorithms are rejected even if the provider advertises them.
 */
const ALLOWED_ID_TOKEN_ALGS = new Set([
  'RS256',
  'RS384',
  'RS512',
  'ES256',
  'ES384',
  'ES512',
  'PS256',
  'PS384',
  'PS512',
]);

const DISCOVERY_TIMEOUT_SEC = 5;
const FAILURE_COOLDOWN_MS = 5_000;

let configurationPromise: Promise<client.Configuration> | null = null;
let lastFailureAt = 0;

/** Clears the cached provider configuration (tests, config reload). */
export function resetOidcClientCache(): void {
  configurationPromise = null;
  lastFailureAt = 0;
}

function requireOidcConfig(): {
  issuer: URL;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
} {
  const { OIDC_ISSUER_URL, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_REDIRECT_URI } = env;
  if (!OIDC_ISSUER_URL || !OIDC_CLIENT_ID || !OIDC_CLIENT_SECRET || !OIDC_REDIRECT_URI) {
    throw new OidcUnavailableError('OIDC is not configured');
  }
  let issuer: URL;
  try {
    issuer = new URL(OIDC_ISSUER_URL);
  } catch {
    throw new OidcUnavailableError('OIDC issuer URL is invalid');
  }
  return {
    issuer,
    clientId: OIDC_CLIENT_ID,
    clientSecret: OIDC_CLIENT_SECRET,
    redirectUri: OIDC_REDIRECT_URI,
  };
}

/**
 * Validates discovered endpoints: every endpoint must stay on the configured
 * issuer's origin and scheme so a tampered discovery document cannot redirect
 * token exchange or JWKS retrieval to another host (SSRF / token exfiltration).
 */
function validateMetadata(issuer: URL, config: client.Configuration): void {
  const metadata = config.serverMetadata();

  if (metadata.issuer !== env.OIDC_ISSUER_URL) {
    throw new OidcUnavailableError('OIDC provider issuer does not match the configured issuer');
  }

  const endpoints: Array<[string, string | undefined]> = [
    ['authorization_endpoint', metadata.authorization_endpoint],
    ['token_endpoint', metadata.token_endpoint],
    ['jwks_uri', metadata.jwks_uri],
    ['end_session_endpoint', metadata.end_session_endpoint],
  ];
  for (const [name, value] of endpoints) {
    if (!value) continue;
    let endpoint: URL;
    try {
      endpoint = new URL(value);
    } catch {
      throw new OidcUnavailableError(`OIDC provider ${name} is not a valid URL`);
    }
    if (endpoint.origin !== issuer.origin || endpoint.protocol !== issuer.protocol) {
      throw new OidcUnavailableError(`OIDC provider ${name} must share the issuer origin`);
    }
  }

  if (!metadata.jwks_uri) {
    throw new OidcUnavailableError('OIDC provider does not advertise a JWKS URI');
  }

  const algs = metadata.id_token_signing_alg_values_supported;
  if (
    !Array.isArray(algs) ||
    algs.length === 0 ||
    !algs.some((alg) => ALLOWED_ID_TOKEN_ALGS.has(alg))
  ) {
    throw new OidcUnavailableError(
      'OIDC provider does not advertise a supported ID token signing algorithm',
    );
  }

  const pkceMethods = metadata.code_challenge_methods_supported;
  if (Array.isArray(pkceMethods) && !pkceMethods.includes('S256')) {
    throw new OidcUnavailableError('OIDC provider does not support PKCE S256');
  }
}

/**
 * Returns the cached provider configuration, performing OIDC discovery once.
 * Failures are cached for a short cooldown so repeated logins do not hammer an
 * unavailable provider.
 */
async function getConfiguration(): Promise<client.Configuration> {
  const { issuer, clientId, clientSecret } = requireOidcConfig();

  if (configurationPromise) return configurationPromise;
  if (Date.now() - lastFailureAt < FAILURE_COOLDOWN_MS) {
    throw new OidcUnavailableError();
  }

  const allowInsecureHttp = issuer.protocol === 'http:' && env.NODE_ENV !== 'production';
  const options: client.DiscoveryRequestOptions = {
    timeout: DISCOVERY_TIMEOUT_SEC,
    ...(allowInsecureHttp ? { execute: [client.allowInsecureRequests] } : {}),
  };
  const metadata: Partial<client.ClientMetadata> = {
    client_secret: clientSecret,
    [client.clockTolerance]: env.OIDC_CLOCK_TOLERANCE_SEC,
  };

  configurationPromise = client
    .discovery(issuer, clientId, metadata, client.ClientSecretPost(clientSecret), options)
    .then((config) => {
      validateMetadata(issuer, config);
      return config;
    })
    .catch((err: unknown) => {
      configurationPromise = null;
      lastFailureAt = Date.now();
      if (err instanceof OidcUnavailableError) throw err;
      throw new OidcUnavailableError();
    });

  return configurationPromise;
}

/** Builds the provider authorization URL for a pending login transaction. */
export async function buildAuthorizationUrl(tx: OidcTransaction): Promise<string> {
  const config = await getConfiguration();
  const { redirectUri } = requireOidcConfig();
  const codeChallenge = await client.calculatePKCECodeChallenge(tx.codeVerifier);

  const url = client.buildAuthorizationUrl(config, {
    redirect_uri: redirectUri,
    scope: env.OIDC_SCOPES,
    response_type: 'code',
    state: tx.state,
    nonce: tx.nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });
  return url.href;
}

/**
 * Reads the `alg` header of a compact JWS without verifying it. Used only to
 * enforce our algorithm allowlist before trusting the already-verified claims.
 */
function readJwtAlg(jwt: string): string | undefined {
  const headerSegment = jwt.split('.')[0];
  if (!headerSegment) return undefined;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(headerSegment, 'base64url').toString('utf8'));
    if (parsed && typeof parsed === 'object' && 'alg' in parsed) {
      const alg = (parsed as { alg?: unknown }).alg;
      return typeof alg === 'string' ? alg : undefined;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * Redeems the authorization code (PKCE + confidential client) and returns the
 * verified ID token identity. State, nonce, signature, issuer, audience and
 * expiry are all checked by openid-client.
 */
export async function exchangeCode(
  callbackUrl: URL,
  tx: Pick<OidcTransaction, 'state' | 'nonce' | 'codeVerifier'>,
): Promise<OidcLoginResult> {
  const config = await getConfiguration();

  const tokens = await client.authorizationCodeGrant(config, callbackUrl, {
    pkceCodeVerifier: tx.codeVerifier,
    expectedState: tx.state,
    expectedNonce: tx.nonce,
    idTokenExpected: true,
  });

  // Providers commonly advertise symmetric (HS*) algorithms alongside
  // asymmetric ones; accept only our asymmetric allowlist for the token we
  // actually received.
  const idTokenAlg = tokens.id_token ? readJwtAlg(tokens.id_token) : undefined;
  if (!idTokenAlg || !ALLOWED_ID_TOKEN_ALGS.has(idTokenAlg)) {
    throw new Error('OIDC ID token uses an unsupported signing algorithm');
  }

  const claims = tokens.claims();
  if (!claims) {
    throw new Error('OIDC provider returned no ID token');
  }

  const sub = typeof claims.sub === 'string' ? claims.sub : '';
  if (!sub) {
    throw new Error('OIDC ID token has no subject');
  }
  const rawClaims = claims as unknown as Record<string, unknown>;
  const email = typeof rawClaims.email === 'string' ? rawClaims.email : undefined;
  const emailVerified = rawClaims.email_verified === true;

  return {
    identity: { sub, email, emailVerified, claims: rawClaims },
    refreshToken: tokens.refresh_token,
  };
}

/**
 * Redeems the stored provider refresh token. Throws when the provider rejects
 * it (user disabled, SSO session ended, client changed) — callers treat any
 * thrown error as "the federated session is no longer valid".
 */
export async function refreshProviderToken(
  providerRefreshToken: string,
): Promise<ProviderRefreshResult> {
  const config = await getConfiguration();
  const tokens = await client.refreshTokenGrant(config, providerRefreshToken);
  return { refreshToken: tokens.refresh_token };
}

/** Builds the provider end-session URL used for RP-initiated (federated) logout. */
export async function buildEndSessionUrl(): Promise<string> {
  const config = await getConfiguration();
  const metadata = config.serverMetadata();
  if (!metadata.end_session_endpoint) {
    throw new OidcUnavailableError('OIDC provider does not support RP-initiated logout');
  }
  const parameters: Record<string, string> = {};
  if (env.OIDC_POST_LOGOUT_REDIRECT_URI) {
    parameters.post_logout_redirect_uri = env.OIDC_POST_LOGOUT_REDIRECT_URI;
  }
  return client.buildEndSessionUrl(config, parameters).href;
}

/** Generates fresh CSPRNG-backed transaction material (state, nonce, PKCE verifier). */
export function createTransactionSecrets(): { state: string; nonce: string; codeVerifier: string } {
  return {
    state: client.randomState(),
    nonce: client.randomNonce(),
    codeVerifier: client.randomPKCECodeVerifier(),
  };
}
