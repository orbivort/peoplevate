import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { UserRole } from '#prisma';

const authState = vi.hoisted(() => ({
  role: 'ADMIN',
  userId: 'admin-1',
}));

vi.mock('../middleware/auth.js', () => ({
  authenticate: vi.fn((req: { user?: unknown }, _res: unknown, next: () => void): void => {
    req.user = {
      userId: authState.userId,
      email: 'admin@example.invalid',
      role: authState.role,
      employeeId: null,
    };
    next();
  }),
  getAuthUser: vi.fn(
    (req: { user?: { userId: string } }): { userId: string } => req.user as { userId: string },
  ),
}));

vi.mock('../services/n8n-credential-service.js', () => ({
  N8N_DEFAULT_EXPIRY_DAYS: 90,
  N8N_MAX_EXPIRY_DAYS: 365,
  createN8nCredential: vi.fn(),
  listN8nCredentials: vi.fn(),
  revokeN8nCredential: vi.fn(),
}));

vi.mock('../config/logger.js', () => ({
  logger: { error: vi.fn() },
}));

import {
  createN8nCredential,
  listN8nCredentials,
  revokeN8nCredential,
} from '../services/n8n-credential-service.js';
import { logger } from '../config/logger.js';
import { n8nCredentialRoutes } from './n8n-credential-routes.js';

const mocked = {
  create: vi.mocked(createN8nCredential),
  list: vi.mocked(listN8nCredentials),
  revoke: vi.mocked(revokeN8nCredential),
  loggerError: vi.mocked(logger.error),
};

const credential = {
  id: 'credential-1',
  label: 'Production n8n',
  keyPrefix: 'pv_n8n_12345678',
  createdAt: new Date('2027-01-01T00:00:00.000Z'),
  expiresAt: new Date('2027-04-01T00:00:00.000Z'),
  lastUsedAt: null,
  revokedAt: null,
  status: 'active' as const,
};

function buildApp(): express.Express {
  const app = express();
  app.use(express.json());
  app.use('/api/n8n-credentials', n8nCredentialRoutes);
  return app;
}

describe('n8n-credential-routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.role = UserRole.ADMIN;
    mocked.create.mockResolvedValue({
      credential,
      key: `pv_n8n_${'b'.repeat(64)}`,
    });
    mocked.list.mockResolvedValue([credential]);
    mocked.revoke.mockResolvedValue({
      credential: { ...credential, status: 'revoked', revokedAt: new Date() },
      changed: true,
    });
  });

  it('is Admin-only', async () => {
    authState.role = UserRole.HR_MANAGER;

    const res = await request(buildApp()).get('/api/n8n-credentials');

    expect(res.status).toBe(403);
    expect(mocked.list).not.toHaveBeenCalled();
  });

  it('returns the new key once with no-store headers', async () => {
    const res = await request(buildApp())
      .post('/api/n8n-credentials')
      .send({ label: 'Production n8n' });

    expect(res.status).toBe(201);
    expect(mocked.create).toHaveBeenCalledWith({
      label: 'Production n8n',
      expiresInDays: 90,
      createdById: 'admin-1',
    });
    expect(res.body).toEqual({
      credential: {
        ...credential,
        createdAt: credential.createdAt.toISOString(),
        expiresAt: credential.expiresAt.toISOString(),
      },
      key: `pv_n8n_${'b'.repeat(64)}`,
    });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('accepts a bounded custom lifetime', async () => {
    const res = await request(buildApp()).post('/api/n8n-credentials').send({ expiresInDays: 30 });

    expect(res.status).toBe(201);
    expect(mocked.create).toHaveBeenCalledWith({
      label: undefined,
      expiresInDays: 30,
      createdById: 'admin-1',
    });
  });

  it('list responses contain metadata only, never a key', async () => {
    const res = await request(buildApp()).get('/api/n8n-credentials');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      credentials: [
        {
          ...credential,
          createdAt: credential.createdAt.toISOString(),
          expiresAt: credential.expiresAt.toISOString(),
        },
      ],
    });
    expect(JSON.stringify(res.body)).not.toContain(`pv_n8n_${'b'.repeat(64)}`);
    expect(res.body.credentials[0]).not.toHaveProperty('key');
    expect(res.body.credentials[0]).not.toHaveProperty('keyHash');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('rejects invalid input without echoing unknown values', async () => {
    const res = await request(buildApp())
      .post('/api/n8n-credentials')
      .send({ secret: 'should-not-appear' });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: 'Invalid request',
      code: 'invalid_request',
      requestId: expect.any(String),
    });
    expect(JSON.stringify(res.body)).not.toContain('should-not-appear');
    expect(mocked.create).not.toHaveBeenCalled();
  });

  it('reports a known invalid field without its value', async () => {
    const res = await request(buildApp())
      .post('/api/n8n-credentials')
      .send({ expiresInDays: 400, label: 'x'.repeat(100) });

    expect(res.status).toBe(400);
    expect(res.body.fields).toEqual(['label', 'expiresInDays']);
    expect(JSON.stringify(res.body)).not.toContain('x'.repeat(100));
  });

  it('revokes a credential and is idempotent through the service', async () => {
    const res = await request(buildApp()).post(
      '/api/n8n-credentials/00000000-0000-4000-8000-000000000001/revoke',
    );

    expect(res.status).toBe(200);
    expect(mocked.revoke).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000001', 'admin-1');
    expect(res.body.credential.status).toBe('revoked');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('rejects a malformed credential ID', async () => {
    const res = await request(buildApp()).post('/api/n8n-credentials/not-a-uuid/revoke');

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: 'invalid_request', fields: ['id'] });
    expect(mocked.revoke).not.toHaveBeenCalled();
  });

  it('keeps raw service errors out of responses and logs', async () => {
    const secret = `pv_n8n_${'c'.repeat(64)}`;
    mocked.list.mockRejectedValue(new Error(`failed with ${secret}`));

    const res = await request(buildApp()).get('/api/n8n-credentials');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: 'Internal server error',
      code: 'internal_error',
      requestId: expect.any(String),
    });
    expect(JSON.stringify(res.body)).not.toContain(secret);
    expect(JSON.stringify(mocked.loggerError.mock.calls)).not.toContain(secret);
    expect(mocked.loggerError).toHaveBeenCalledWith(
      'n8n request failed',
      expect.objectContaining({
        surface: 'credentials',
        requestId: res.body.requestId,
        errorName: 'Error',
      }),
    );
  });
});
