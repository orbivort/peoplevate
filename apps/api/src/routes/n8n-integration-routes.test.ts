import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { EmploymentStatus } from '#prisma';
import { HttpError } from '../utils/http-error.js';

vi.mock('../services/n8n-credential-service.js', () => ({
  resolveActiveN8nCredential: vi.fn(),
}));

vi.mock('../services/n8n-employee-service.js', () => ({
  listN8nEmployees: vi.fn(),
  getN8nEmployee: vi.fn(),
}));

vi.mock('../config/logger.js', () => ({
  logger: { error: vi.fn() },
}));

import { resolveActiveN8nCredential } from '../services/n8n-credential-service.js';
import { getN8nEmployee, listN8nEmployees } from '../services/n8n-employee-service.js';
import { logger } from '../config/logger.js';
import { n8nIntegrationRoutes } from './n8n-integration-routes.js';

const mocked = {
  resolve: vi.mocked(resolveActiveN8nCredential),
  list: vi.mocked(listN8nEmployees),
  get: vi.mocked(getN8nEmployee),
  loggerError: vi.mocked(logger.error),
};

const key = `pv_n8n_${'a'.repeat(64)}`;
const departmentId = '00000000-0000-4000-8000-000000000001';
const roleId = '00000000-0000-4000-8000-000000000002';
const employeeId = '00000000-0000-4000-8000-000000000003';
const record = {
  employeeId,
  employeeNumber: 'EMP-2027-0001',
  name: { first: 'Ada', last: 'Lovelace' },
  role: { id: roleId, name: 'Staff Engineer' },
  department: { id: departmentId, name: 'Engineering' },
  status: EmploymentStatus.ACTIVE,
};

function buildApp(): express.Express {
  const app = express();
  app.use('/api/integrations/n8n', n8nIntegrationRoutes);
  return app;
}

function authorized(test: request.Test): request.Test {
  return test.set('Authorization', `Bearer ${key}`);
}

describe('n8n-integration-routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.resolve.mockResolvedValue({ id: 'credential-1' });
    mocked.list.mockResolvedValue({ employees: [record], total: 1 });
    mocked.get.mockResolvedValue(record);
  });

  it('rejects a missing, unknown or inactive credential with one generic response', async () => {
    const missing = await request(buildApp()).get('/api/integrations/n8n/employees');
    expect(missing.status).toBe(401);
    expect(missing.body).toMatchObject({ code: 'unauthorized' });
    expect(missing.body.requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(missing.headers['cache-control']).toBe('no-store');
    expect(mocked.resolve).not.toHaveBeenCalled();

    mocked.resolve.mockResolvedValue(null);
    const unknown = await authorized(request(buildApp()).get('/api/integrations/n8n/employees'));
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual({
      error: 'Invalid or missing credential',
      code: 'unauthorized',
      requestId: expect.any(String),
    });
    expect(mocked.list).not.toHaveBeenCalled();
  });

  it('lists records with validated filters and pagination', async () => {
    const res = await authorized(
      request(buildApp()).get('/api/integrations/n8n/employees').query({
        employeeNumber: 'EMP-2027-0001',
        departmentId,
        roleId,
        status: EmploymentStatus.ACTIVE,
        page: 2,
        pageSize: 10,
      }),
    );

    expect(res.status).toBe(200);
    expect(mocked.resolve).toHaveBeenCalledWith(key);
    expect(mocked.list).toHaveBeenCalledWith(
      {
        employeeNumber: 'EMP-2027-0001',
        departmentId,
        roleId,
        status: EmploymentStatus.ACTIVE,
        page: 2,
        pageSize: 10,
      },
      'credential-1',
    );
    expect(res.body).toEqual({
      data: [record],
      pagination: { page: 2, pageSize: 10, total: 1, totalPages: 1 },
    });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('applies bounded defaults and computes an empty last page', async () => {
    mocked.list.mockResolvedValue({ employees: [], total: 0 });

    const res = await authorized(request(buildApp()).get('/api/integrations/n8n/employees'));

    expect(res.status).toBe(200);
    expect(mocked.list).toHaveBeenCalledWith({ page: 1, pageSize: 50 }, 'credential-1');
    expect(res.body.pagination).toEqual({ page: 1, pageSize: 50, total: 0, totalPages: 0 });
  });

  it('rejects unknown parameters without echoing their names or values', async () => {
    const res = await authorized(
      request(buildApp())
        .get('/api/integrations/n8n/employees')
        .query({ email: 'secret.person@example.invalid' }),
    );

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: 'Invalid request',
      code: 'invalid_request',
      requestId: expect.any(String),
    });
    expect(JSON.stringify(res.body)).not.toContain('email');
    expect(JSON.stringify(res.body)).not.toContain('secret.person');
    expect(mocked.list).not.toHaveBeenCalled();
    expect(mocked.loggerError).not.toHaveBeenCalled();
  });

  it('reports only allowed field names and never the rejected value', async () => {
    const rejectedValue = 'secret.person@example.invalid';
    const invalidEnum = await authorized(
      request(buildApp()).get('/api/integrations/n8n/employees').query({ status: rejectedValue }),
    );
    expect(invalidEnum.status).toBe(400);
    expect(invalidEnum.body.fields).toEqual(['status']);
    expect(JSON.stringify(invalidEnum.body)).not.toContain(rejectedValue);

    const invalidBounds = await authorized(
      request(buildApp())
        .get('/api/integrations/n8n/employees')
        .query({ page: 1001, pageSize: 101 }),
    );
    expect(invalidBounds.status).toBe(400);
    expect(invalidBounds.body.fields).toEqual(['page', 'pageSize']);

    const invalidNumber = await authorized(
      request(buildApp())
        .get('/api/integrations/n8n/employees')
        .query({ employeeNumber: 'secret.person@example.invalid' }),
    );
    expect(invalidNumber.status).toBe(400);
    expect(invalidNumber.body.fields).toEqual(['employeeNumber']);
    expect(JSON.stringify(invalidNumber.body)).not.toContain(rejectedValue);
    expect(mocked.list).not.toHaveBeenCalled();
  });

  it('returns one record for a valid employee ID', async () => {
    const res = await authorized(
      request(buildApp()).get(`/api/integrations/n8n/employees/${employeeId}`),
    );

    expect(res.status).toBe(200);
    expect(mocked.get).toHaveBeenCalledWith(employeeId, 'credential-1');
    expect(res.body).toEqual({ data: record });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('rejects a malformed employee ID before querying', async () => {
    const res = await authorized(
      request(buildApp()).get('/api/integrations/n8n/employees/not-a-uuid'),
    );

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: 'invalid_request', fields: ['employeeId'] });
    expect(mocked.get).not.toHaveBeenCalled();
  });

  it('maps a missing employee to a structured 404', async () => {
    mocked.get.mockRejectedValue(new HttpError(404, 'Employee not found', 'not_found'));

    const res = await authorized(
      request(buildApp()).get(`/api/integrations/n8n/employees/${employeeId}`),
    );

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: 'Resource not found',
      code: 'not_found',
      requestId: expect.any(String),
    });
    expect(mocked.loggerError).not.toHaveBeenCalled();
  });

  it('does not expose a service error message even on a handled 4xx', async () => {
    mocked.get.mockRejectedValue(
      new HttpError(404, 'Employee secret.person@example.invalid not found', 'not_found'),
    );

    const res = await authorized(
      request(buildApp()).get(`/api/integrations/n8n/employees/${employeeId}`),
    );

    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toContain('secret.person');
    expect(res.body.error).toBe('Resource not found');
  });

  it('does not leak error messages, keys or values in a 500 response or log', async () => {
    const sensitiveMessage = `failed for ${key} and secret.person@example.invalid`;
    mocked.get.mockRejectedValue(new Error(sensitiveMessage));

    const res = await authorized(
      request(buildApp()).get(`/api/integrations/n8n/employees/${employeeId}`),
    );

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: 'Internal server error',
      code: 'internal_error',
      requestId: expect.any(String),
    });
    expect(JSON.stringify(res.body)).not.toContain('secret.person');
    expect(JSON.stringify(res.body)).not.toContain(key);

    const logged = JSON.stringify(mocked.loggerError.mock.calls);
    expect(logged).not.toContain('secret.person');
    expect(logged).not.toContain(key);
    expect(mocked.loggerError).toHaveBeenCalledWith(
      'n8n request failed',
      expect.objectContaining({
        surface: 'directory',
        requestId: res.body.requestId,
        credentialId: 'credential-1',
        errorName: 'Error',
      }),
    );
  });
});
