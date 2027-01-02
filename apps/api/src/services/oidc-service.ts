import crypto from 'node:crypto';
import { z } from 'zod';
import { AuditAction, AuditEntity, AuthMethod, Prisma, UserRole, UserStatus } from '#prisma';
import { prisma } from '../config/prisma.js';
import { env, parseOidcRoleMap, type OidcRoleMap } from '../config/env.js';
import { decrypt, encrypt } from '../utils/crypto.js';
import { withAuditContext } from '../utils/audit-context.js';
import { OIDC_TX_MAX_AGE_MS } from '../utils/auth-cookies.js';
import { logAuditEvent } from './audit-service.js';
import { checkFailedLoginSpike } from './breach-service.js';
import * as oidcClient from './oidc-client.js';
import {
  OidcUnavailableError,
  type OidcTransaction,
  type VerifiedIdentity,
} from './oidc-client.js';
import { establishSession, normalizeIp, type AuthResult } from './auth-service.js';

/** Stable error codes surfaced to the SPA on the login page. */
export type OidcErrorCode =
  | 'sso_denied'
  | 'sso_invalid_response'
  | 'sso_no_account'
  | 'sso_account_disabled'
  | 'sso_unavailable';

export type OidcLoginOutcome =
  | {
      status: 'session';
      refreshToken: string;
      user: AuthResult['user'];
      returnTo: string;
    }
  | { status: 'error'; code: OidcErrorCode };

const MAX_RETURN_TO_LENGTH = 512;
const CLOCK_SKEW_MS = 60_000;

/** Highest-privilege-first precedence used when several mapped groups match. */
const ROLE_PRECEDENCE: readonly UserRole[] = [
  UserRole.ADMIN,
  UserRole.HR_MANAGER,
  UserRole.MANAGER,
  UserRole.EMPLOYEE,
];

const transactionSchema = z.object({
  state: z.string().min(1),
  nonce: z.string().min(1),
  codeVerifier: z.string().min(1),
  returnTo: z.string(),
  issuedAt: z.number().int(),
});

const userInclude = { employee: { select: { id: true } } } as const;

/** Whether OIDC login is configured and enabled. */
export function isOidcEnabled(): boolean {
  return env.OIDC_ENABLED;
}

/**
 * Accepts only a root-relative SPA path as the post-login destination. Anything
 * that could leave the origin (`//host`, absolute URLs, backslashes, control
 * characters) is replaced with `/`.
 */
export function sanitizeReturnTo(value: unknown): string {
  if (typeof value !== 'string') return '/';
  if (value.length === 0 || value.length > MAX_RETURN_TO_LENGTH) return '/';
  if (!value.startsWith('/') || value.startsWith('//')) return '/';
  if (value.includes('\\')) return '/';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return '/';
  }
  return value;
}

/** Constant-time string comparison for state values. */
function constantTimeEqual(a: string, b: string): boolean {
  // Hash both to a fixed length so timingSafeEqual never throws on length mismatch.
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Resolves the value at a dot-separated claim path (e.g. `groups` or
 * `realm_access.roles`), returning undefined when any segment is missing.
 */
export function getClaimPath(claims: Readonly<Record<string, unknown>>, path: string): unknown {
  let current: unknown = claims;
  for (const segment of path.split('.')) {
    if (typeof current !== 'object' || current === null || Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

/**
 * Maps the user's group/role claim values to a local role using the configured
 * role map. Returns null when no configured group matches (the caller keeps the
 * user's existing local role).
 */
export function mapRoleFromClaims(claimValues: unknown, roleMap: OidcRoleMap): UserRole | null {
  if (!Array.isArray(claimValues)) return null;
  const granted = new Set(claimValues.filter((v): v is string => typeof v === 'string'));
  if (granted.size === 0) return null;
  for (const role of ROLE_PRECEDENCE) {
    const groups = roleMap[role];
    if (groups?.some((group) => granted.has(group))) return role;
  }
  return null;
}

function buildTransaction(returnTo: unknown): OidcTransaction {
  const secrets = oidcClient.createTransactionSecrets();
  return {
    state: secrets.state,
    nonce: secrets.nonce,
    codeVerifier: secrets.codeVerifier,
    returnTo: sanitizeReturnTo(returnTo),
    issuedAt: Date.now(),
  };
}

function sealTransaction(tx: OidcTransaction): string {
  return encrypt(JSON.stringify(tx));
}

function openTransaction(raw: string | undefined): OidcTransaction | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(decrypt(raw));
  } catch {
    return null;
  }
  const result = transactionSchema.safeParse(parsed);
  if (!result.success) return null;
  const tx = result.data;
  const age = Date.now() - tx.issuedAt;
  if (age < -CLOCK_SKEW_MS || age > OIDC_TX_MAX_AGE_MS) return null;
  return tx;
}

/**
 * Starts a login: returns the provider authorization URL and the encrypted
 * transaction that the route stores in the short-lived `oidc_tx` cookie.
 */
export async function beginLogin(returnTo?: unknown): Promise<{
  authorizationUrl: string;
  transactionCookie: string;
}> {
  const tx = buildTransaction(returnTo);
  const authorizationUrl = await oidcClient.buildAuthorizationUrl(tx);
  return { authorizationUrl, transactionCookie: sealTransaction(tx) };
}

async function recordFailedAttempt(ipAddress: string | undefined, reason: string): Promise<void> {
  const ip = normalizeIp(ipAddress);
  await logAuditEvent({
    actorId: null,
    actorName: null,
    action: AuditAction.LOGIN,
    entity: AuditEntity.AUTH,
    ...(ip ? { entityId: ip } : {}),
    newValue: { outcome: 'FAILED', reason },
  });
  if (ip) {
    await checkFailedLoginSpike(ip);
  }
}

interface ResolvedUser {
  id: string;
  email: string;
  role: UserRole;
  employeeId: string | null;
}

type Resolution =
  { ok: true; user: ResolvedUser } | { ok: false; code: OidcErrorCode; reason: string };

/**
 * Maps the verified identity to a local User:
 *  - bound by (issuer, subject) is authoritative;
 *  - otherwise links by verified email to an existing local account (no
 *    auto-provisioning), refusing an email already bound to another subject;
 *  - refuses deleted/deactivated accounts;
 *  - activates PENDING_SETUP accounts (SSO-first invitees never need a password);
 *  - applies the configured group → role map when a mapped group matches.
 */
async function resolveUser(identity: VerifiedIdentity): Promise<Resolution> {
  const issuer = env.OIDC_ISSUER_URL ?? '';

  let user = await prisma.user.findUnique({
    where: { oidc_issuer_oidc_subject: { oidc_issuer: issuer, oidc_subject: identity.sub } },
    include: userInclude,
  });

  if (!user) {
    const email = identity.email?.trim().toLowerCase();
    if (!email || !identity.emailVerified) {
      return { ok: false, code: 'sso_no_account', reason: 'OIDC_NO_ACCOUNT' };
    }

    const existing = await prisma.user.findUnique({ where: { email }, include: userInclude });
    if (!existing || existing.deleted_at) {
      return { ok: false, code: 'sso_no_account', reason: 'OIDC_NO_ACCOUNT' };
    }
    if (existing.status === UserStatus.DEACTIVATED) {
      return { ok: false, code: 'sso_account_disabled', reason: 'OIDC_ACCOUNT_DISABLED' };
    }
    if (
      existing.oidc_subject &&
      (existing.oidc_subject !== identity.sub || existing.oidc_issuer !== issuer)
    ) {
      return { ok: false, code: 'sso_no_account', reason: 'OIDC_ACCOUNT_CONFLICT' };
    }

    try {
      await withAuditContext(prisma, existing.id, existing.email, async (tx) =>
        tx.user.update({
          where: { id: existing.id },
          data: { oidc_issuer: issuer, oidc_subject: identity.sub },
        }),
      );
    } catch (err) {
      // Concurrent first login for the same subject: re-read by subject and
      // continue if this request lost the race to the same account.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        user = await prisma.user.findUnique({
          where: { oidc_issuer_oidc_subject: { oidc_issuer: issuer, oidc_subject: identity.sub } },
          include: userInclude,
        });
        if (!user) {
          return { ok: false, code: 'sso_no_account', reason: 'OIDC_ACCOUNT_CONFLICT' };
        }
      } else {
        throw err;
      }
    }

    if (!user) {
      user = { ...existing, oidc_issuer: issuer, oidc_subject: identity.sub };
    }
  }

  if (user.deleted_at) {
    return { ok: false, code: 'sso_account_disabled', reason: 'OIDC_ACCOUNT_DELETED' };
  }
  if (user.status === UserStatus.DEACTIVATED) {
    return { ok: false, code: 'sso_account_disabled', reason: 'OIDC_ACCOUNT_DISABLED' };
  }

  const mappedRole = mapRoleFromClaims(
    getClaimPath(identity.claims, env.OIDC_ROLES_CLAIM),
    parseOidcRoleMap(env.OIDC_ROLE_MAP),
  );
  const nextRole = mappedRole ?? user.role;
  const needsRoleUpdate = nextRole !== user.role;
  const needsActivation = user.status === UserStatus.PENDING_SETUP;

  if (needsRoleUpdate || needsActivation) {
    await withAuditContext(prisma, user.id, user.email, async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          ...(needsRoleUpdate ? { role: nextRole } : {}),
          ...(needsActivation
            ? { status: UserStatus.ACTIVE, setup_token: null, setup_token_expires: null }
            : {}),
        },
      });
    });
  }

  return {
    ok: true,
    user: {
      id: user.id,
      email: user.email,
      role: nextRole,
      employeeId: user.employee?.id ?? null,
    },
  };
}

/**
 * Completes a login from the provider callback: validates the transaction and
 * authorization response, exchanges the code, resolves/links the local user,
 * and establishes a normal Peoplevate session (refresh cookie token + audit).
 *
 * Never throws for expected authentication failures; returns an error code that
 * the route maps to the login page. Configuration/discovery problems return
 * `sso_unavailable`.
 */
export async function completeLogin(input: {
  callbackUrl: URL;
  rawTransactionCookie: string | undefined;
  ipAddress?: string | undefined;
}): Promise<OidcLoginOutcome> {
  const { callbackUrl, rawTransactionCookie, ipAddress } = input;

  const fail = async (code: OidcErrorCode, reason: string): Promise<OidcLoginOutcome> => {
    await recordFailedAttempt(ipAddress, reason);
    return { status: 'error', code };
  };

  if (!isOidcEnabled()) {
    return fail('sso_unavailable', 'OIDC_DISABLED');
  }

  const tx = openTransaction(rawTransactionCookie);
  if (!tx) {
    return fail('sso_invalid_response', 'OIDC_INVALID_TRANSACTION');
  }

  const state = callbackUrl.searchParams.get('state');
  if (!state || !constantTimeEqual(state, tx.state)) {
    return fail('sso_invalid_response', 'OIDC_STATE_MISMATCH');
  }

  const providerError = callbackUrl.searchParams.get('error');
  if (providerError) {
    return providerError === 'access_denied'
      ? fail('sso_denied', 'OIDC_PROVIDER_DENIED')
      : fail('sso_invalid_response', 'OIDC_PROVIDER_ERROR');
  }

  let exchanged: Awaited<ReturnType<typeof oidcClient.exchangeCode>>;
  try {
    exchanged = await oidcClient.exchangeCode(callbackUrl, {
      state: tx.state,
      nonce: tx.nonce,
      codeVerifier: tx.codeVerifier,
    });
  } catch (err) {
    if (err instanceof OidcUnavailableError) {
      return fail('sso_unavailable', 'OIDC_UNAVAILABLE');
    }
    return fail('sso_invalid_response', 'OIDC_INVALID_RESPONSE');
  }

  const resolution = await resolveUser(exchanged.identity);
  if (!resolution.ok) {
    return fail(resolution.code, resolution.reason);
  }

  const session = await establishSession(resolution.user, {
    authMethod: AuthMethod.OIDC,
    oidcRefreshToken: exchanged.refreshToken ?? null,
  });

  return {
    status: 'session',
    refreshToken: session.refreshToken,
    user: session.user,
    returnTo: tx.returnTo,
  };
}

/**
 * Builds the provider end-session URL for federated logout, or undefined when
 * OIDC is disabled or the provider does not support RP-initiated logout.
 */
export async function buildLogoutUrl(): Promise<string | undefined> {
  if (!isOidcEnabled()) return undefined;
  try {
    return await oidcClient.buildEndSessionUrl();
  } catch {
    return undefined;
  }
}
