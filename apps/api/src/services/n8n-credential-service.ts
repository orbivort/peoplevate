import { prisma } from '../config/prisma.js';
import { addDays, generateToken, hashToken } from '../utils/token.js';
import { AuditAction, AuditEntity } from '#prisma';
import { HttpError } from '../utils/http-error.js';

/**
 * Machine credentials are intentionally limited to the fixed n8n employee
 * directory read surface. There is no scope field: these keys cannot be used
 * by any other route, so they cannot be widened by changing metadata.
 */
export const N8N_KEY_PREFIX = 'pv_n8n_';
export const N8N_DEFAULT_EXPIRY_DAYS = 90;
export const N8N_MAX_EXPIRY_DAYS = 365;

const KEY_BYTES = 32;
const DISPLAY_PREFIX_CHARS = 8;

const credentialMetadataSelect = {
  id: true,
  label: true,
  key_prefix: true,
  created_at: true,
  expires_at: true,
  last_used_at: true,
  revoked_at: true,
} as const;

interface CredentialMetadataRow {
  id: string;
  label: string | null;
  key_prefix: string;
  created_at: Date;
  expires_at: Date;
  last_used_at: Date | null;
  revoked_at: Date | null;
}

export interface N8nCredentialView {
  id: string;
  label: string | null;
  keyPrefix: string;
  createdAt: Date;
  expiresAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  status: 'active' | 'expired' | 'revoked';
}

function toCredentialView(row: CredentialMetadataRow, now = new Date()): N8nCredentialView {
  let status: N8nCredentialView['status'] = 'active';
  if (row.revoked_at) {
    status = 'revoked';
  } else if (row.expires_at <= now) {
    status = 'expired';
  }

  return {
    id: row.id,
    label: row.label,
    keyPrefix: row.key_prefix,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    lastUsedAt: row.last_used_at,
    revokedAt: row.revoked_at,
    status,
  };
}

export async function createN8nCredential(input: {
  label?: string | undefined;
  expiresInDays: number;
  createdById: string;
}): Promise<{ credential: N8nCredentialView; key: string }> {
  const key = `${N8N_KEY_PREFIX}${generateToken(KEY_BYTES)}`;
  const keyHash = hashToken(key);
  const keyPrefix = key.slice(0, N8N_KEY_PREFIX.length + DISPLAY_PREFIX_CHARS);
  const expiresAt = addDays(input.expiresInDays);

  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.n8nCredential.create({
      data: {
        key_hash: keyHash,
        key_prefix: keyPrefix,
        label: input.label ?? null,
        created_by_id: input.createdById,
        expires_at: expiresAt,
      },
      select: credentialMetadataSelect,
    });

    await tx.auditLog.create({
      data: {
        actor_id: input.createdById,
        actor_name: null,
        action: AuditAction.CREATE,
        entity: AuditEntity.INTEGRATION_CREDENTIALS,
        entity_id: created.id,
        new_value: { expiresAt: created.expires_at.toISOString() },
      },
    });

    return created;
  });

  return { credential: toCredentialView(row), key };
}

export async function listN8nCredentials(): Promise<N8nCredentialView[]> {
  const rows = await prisma.n8nCredential.findMany({
    select: credentialMetadataSelect,
    orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
  });

  const now = new Date();
  return rows.map((row) => toCredentialView(row, now));
}

export async function revokeN8nCredential(
  id: string,
  actorId: string,
): Promise<{ credential: N8nCredentialView; changed: boolean }> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.n8nCredential.findUnique({
      where: { id },
      select: { id: true, revoked_at: true },
    });

    if (!existing) {
      throw new HttpError(404, 'Credential not found', 'not_found');
    }

    if (existing.revoked_at) {
      const credential = await tx.n8nCredential.findUniqueOrThrow({
        where: { id },
        select: credentialMetadataSelect,
      });
      return { credential: toCredentialView(credential), changed: false };
    }

    const credential = await tx.n8nCredential.update({
      where: { id },
      data: { revoked_at: new Date() },
      select: credentialMetadataSelect,
    });

    await tx.auditLog.create({
      data: {
        actor_id: actorId,
        actor_name: null,
        action: AuditAction.UPDATE,
        entity: AuditEntity.INTEGRATION_CREDENTIALS,
        entity_id: credential.id,
        new_value: { revoked: true },
      },
    });

    return { credential: toCredentialView(credential), changed: true };
  });
}

/**
 * Resolve a presented key to an active credential. A missing, malformed,
 * unknown, expired or revoked key is indistinguishable to the caller.
 */
export async function resolveActiveN8nCredential(
  presentedKey: string,
): Promise<{ id: string } | null> {
  if (!new RegExp(`^${N8N_KEY_PREFIX}[0-9a-f]{64}$`).test(presentedKey)) {
    return null;
  }

  const now = new Date();
  const row = await prisma.n8nCredential.findUnique({
    where: { key_hash: hashToken(presentedKey) },
    select: { id: true, expires_at: true, revoked_at: true },
  });

  if (!row || row.revoked_at || row.expires_at <= now) {
    return null;
  }

  await prisma.n8nCredential.update({
    where: { id: row.id },
    data: { last_used_at: now },
    select: { id: true },
  });

  return { id: row.id };
}
