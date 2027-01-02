import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditAction, AuditEntity } from '#prisma';

vi.mock('../config/prisma.js', () => ({
  prisma: {
    n8nCredential: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

import { prisma } from '../config/prisma.js';
import { hashToken } from '../utils/token.js';
import {
  N8N_KEY_PREFIX,
  createN8nCredential,
  listN8nCredentials,
  resolveActiveN8nCredential,
  revokeN8nCredential,
} from './n8n-credential-service.js';

const mocked = {
  findMany: vi.mocked(prisma.n8nCredential.findMany),
  findUnique: vi.mocked(prisma.n8nCredential.findUnique),
  update: vi.mocked(prisma.n8nCredential.update),
  transaction: vi.mocked(prisma.$transaction),
};

const now = new Date();
const future = new Date(now.getTime() + 60_000);
const past = new Date(now.getTime() - 60_000);

function txMock() {
  return {
    n8nCredential: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      update: vi.fn(),
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({}),
    },
  };
}

function metadataRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'credential-1',
    label: 'Production n8n',
    key_prefix: `${N8N_KEY_PREFIX}12345678`,
    created_at: now,
    expires_at: future,
    last_used_at: null,
    revoked_at: null,
    ...overrides,
  };
}

describe('n8n-credential-service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns a new key once and stores only its hash and display prefix', async () => {
    const tx = txMock();
    tx.n8nCredential.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) =>
        metadataRow({
          label: data.label,
          key_prefix: data.key_prefix,
          expires_at: data.expires_at,
        }),
    );
    mocked.transaction.mockImplementation(async (arg: unknown) => {
      if (typeof arg !== 'function') {
        throw new Error('expected interactive transaction');
      }
      return (arg as (client: typeof tx) => Promise<unknown>)(tx);
    });

    const result = await createN8nCredential({
      label: 'Production n8n',
      expiresInDays: 30,
      createdById: 'admin-1',
    });

    const createArgs = tx.n8nCredential.create.mock.calls[0]![0] as {
      data: {
        key_hash: string;
        key_prefix: string;
        label: string | null;
        created_by_id: string;
        expires_at: Date;
      };
    };
    expect(result.key).toMatch(new RegExp(`^${N8N_KEY_PREFIX}[0-9a-f]{64}$`));
    expect(createArgs.data.key_hash).toBe(hashToken(result.key));
    expect(createArgs.data.key_hash).not.toBe(result.key);
    expect(createArgs.data.key_prefix).toBe(result.key.slice(0, N8N_KEY_PREFIX.length + 8));
    expect(createArgs.data.label).toBe('Production n8n');
    expect(createArgs.data.created_by_id).toBe('admin-1');
    expect(JSON.stringify(createArgs.data)).not.toContain(result.key);
    expect(result.credential.status).toBe('active');
    expect(result.credential.keyPrefix).toBe(createArgs.data.key_prefix);

    const auditArgs = tx.auditLog.create.mock.calls[0]![0] as {
      data: Record<string, unknown>;
    };
    expect(auditArgs.data).toEqual({
      actor_id: 'admin-1',
      actor_name: null,
      action: AuditAction.CREATE,
      entity: AuditEntity.INTEGRATION_CREDENTIALS,
      entity_id: 'credential-1',
      new_value: { expiresAt: result.credential.expiresAt.toISOString() },
    });
    expect(JSON.stringify(auditArgs.data)).not.toContain(result.key);
    expect(JSON.stringify(auditArgs.data)).not.toContain(createArgs.data.key_hash);
    expect(JSON.stringify(auditArgs.data)).not.toContain('Production n8n');
  });

  it('lists credential metadata without selecting the key hash', async () => {
    mocked.findMany.mockResolvedValue([
      metadataRow(),
      metadataRow({ id: 'credential-2', expires_at: past }),
      metadataRow({ id: 'credential-3', revoked_at: now }),
    ] as never);

    const credentials = await listN8nCredentials();

    const query = mocked.findMany.mock.calls[0]![0] as {
      select: Record<string, boolean>;
    };
    expect(query.select).toEqual({
      id: true,
      label: true,
      key_prefix: true,
      created_at: true,
      expires_at: true,
      last_used_at: true,
      revoked_at: true,
    });
    expect(query.select).not.toHaveProperty('key_hash');
    expect(credentials.map((credential) => credential.status)).toEqual([
      'active',
      'expired',
      'revoked',
    ]);
  });

  it('revokes an active credential and audits the change without key material', async () => {
    const tx = txMock();
    tx.n8nCredential.findUnique.mockResolvedValue({ id: 'credential-1', revoked_at: null });
    tx.n8nCredential.update.mockResolvedValue(metadataRow({ revoked_at: now }));
    mocked.transaction.mockImplementation(async (arg: unknown) => {
      if (typeof arg !== 'function') {
        throw new Error('expected interactive transaction');
      }
      return (arg as (client: typeof tx) => Promise<unknown>)(tx);
    });

    const result = await revokeN8nCredential('credential-1', 'admin-1');

    expect(result.changed).toBe(true);
    expect(result.credential.status).toBe('revoked');
    expect(tx.n8nCredential.update).toHaveBeenCalledWith({
      where: { id: 'credential-1' },
      data: { revoked_at: expect.any(Date) },
      select: expect.any(Object),
    });
    const auditArgs = tx.auditLog.create.mock.calls[0]![0] as {
      data: Record<string, unknown>;
    };
    expect(auditArgs.data).toEqual({
      actor_id: 'admin-1',
      actor_name: null,
      action: AuditAction.UPDATE,
      entity: AuditEntity.INTEGRATION_CREDENTIALS,
      entity_id: 'credential-1',
      new_value: { revoked: true },
    });
  });

  it('treats revocation as idempotent without a second audit event', async () => {
    const tx = txMock();
    tx.n8nCredential.findUnique.mockResolvedValue({ id: 'credential-1', revoked_at: now });
    tx.n8nCredential.findUniqueOrThrow.mockResolvedValue(metadataRow({ revoked_at: now }));
    mocked.transaction.mockImplementation(async (arg: unknown) => {
      if (typeof arg !== 'function') {
        throw new Error('expected interactive transaction');
      }
      return (arg as (client: typeof tx) => Promise<unknown>)(tx);
    });

    const result = await revokeN8nCredential('credential-1', 'admin-1');

    expect(result.changed).toBe(false);
    expect(tx.n8nCredential.update).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('rejects revocation of an unknown credential', async () => {
    const tx = txMock();
    tx.n8nCredential.findUnique.mockResolvedValue(null);
    mocked.transaction.mockImplementation(async (arg: unknown) => {
      if (typeof arg !== 'function') {
        throw new Error('expected interactive transaction');
      }
      return (arg as (client: typeof tx) => Promise<unknown>)(tx);
    });

    await expect(revokeN8nCredential('credential-missing', 'admin-1')).rejects.toMatchObject({
      statusCode: 404,
      code: 'not_found',
    });
  });

  it('rejects malformed and inactive keys without looking them up', async () => {
    expect(await resolveActiveN8nCredential('not-a-key')).toBeNull();
    expect(await resolveActiveN8nCredential(`${N8N_KEY_PREFIX}abc`)).toBeNull();
    expect(mocked.findUnique).not.toHaveBeenCalled();

    mocked.findUnique.mockResolvedValue({
      id: 'credential-1',
      expires_at: future,
      revoked_at: now,
    } as never);
    const key = `${N8N_KEY_PREFIX}${'a'.repeat(64)}`;
    expect(await resolveActiveN8nCredential(key)).toBeNull();

    mocked.findUnique.mockResolvedValue({
      id: 'credential-1',
      expires_at: past,
      revoked_at: null,
    } as never);
    expect(await resolveActiveN8nCredential(key)).toBeNull();
    expect(mocked.update).not.toHaveBeenCalled();
  });

  it('accepts an active key and records its last use', async () => {
    const raw = 'a'.repeat(64);
    const key = `${N8N_KEY_PREFIX}${raw}`;
    mocked.findUnique.mockResolvedValue({
      id: 'credential-1',
      expires_at: future,
      revoked_at: null,
    } as never);
    mocked.update.mockResolvedValue({ id: 'credential-1' } as never);

    await expect(resolveActiveN8nCredential(key)).resolves.toEqual({ id: 'credential-1' });
    expect(mocked.findUnique).toHaveBeenCalledWith({
      where: { key_hash: hashToken(key) },
      select: { id: true, expires_at: true, revoked_at: true },
    });
    expect(mocked.update).toHaveBeenCalledWith({
      where: { id: 'credential-1' },
      data: { last_used_at: expect.any(Date) },
      select: { id: true },
    });
  });
});
