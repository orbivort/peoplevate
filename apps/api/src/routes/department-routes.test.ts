import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import type { Department } from '#prisma';

vi.mock('../config/prisma.js', () => ({
  prisma: {
    department: {
      create: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    employee: { count: vi.fn() },
  },
}));

vi.mock('../middleware/auth.js', () => ({
  authenticate: vi.fn((req: { user?: unknown }, _res: unknown, next: () => void) => {
    req.user = {
      userId: 'u-1',
      email: 'jane@example.com',
      role: 'HR_MANAGER',
      employeeId: 'emp-1',
    };
    next();
  }),
  getAuthUser: vi.fn((req: { user?: unknown }) => req.user),
}));

vi.mock('../middleware/rbac.js', () => ({
  requireHR: vi.fn((_req: unknown, _res: unknown, next: () => void) => next()),
}));

vi.mock('../utils/audit-context.js', () => ({
  withAuditContext: vi.fn(
    (_prisma: unknown, _actorId: string, _actorName: string, cb: () => unknown) => cb(),
  ),
}));

vi.mock('../services/org-service.js', () => ({
  listDepartments: vi.fn(),
  createDepartment: vi.fn(),
  updateDepartment: vi.fn(),
  deleteDepartment: vi.fn(),
}));

import { withAuditContext } from '../utils/audit-context.js';
import * as orgService from '../services/org-service.js';
import { departmentRoutes } from './department-routes.js';
import { errorHandler } from '../middleware/error-handler.js';

const mocked = {
  listDepartments: vi.mocked(orgService.listDepartments),
  createDepartment: vi.mocked(orgService.createDepartment),
  updateDepartment: vi.mocked(orgService.updateDepartment),
  deleteDepartment: vi.mocked(orgService.deleteDepartment),
  withAuditContext: vi.mocked(withAuditContext),
};

function buildApp(): express.Express {
  const app = express();
  app.use(express.json());
  app.use('/api/departments', departmentRoutes);
  app.use(errorHandler);
  return app;
}

/** A fully-populated department row, so fixtures satisfy the Prisma model type. */
function departmentRow(overrides: Partial<Department> = {}): Department {
  return {
    id: 'dep-1',
    name: 'Engineering',
    description: null,
    parent_id: null,
    created_at: new Date('2026-01-01'),
    updated_at: new Date('2026-01-01'),
    deleted_at: null,
    ...overrides,
  };
}

/** `departmentRow` as serialized by Express (Date fields become ISO strings). */
const departmentRowJson = {
  ...departmentRow(),
  created_at: departmentRow().created_at.toISOString(),
  updated_at: departmentRow().updated_at.toISOString(),
};

/** Shape returned by `listDepartments`, including its computed counts. */
const departmentSummary = {
  id: 'dep-1',
  name: 'Engineering',
  description: null,
  parent: null,
  positionCount: 0,
  employeeCount: 0,
  created_at: new Date('2026-01-01'),
  updated_at: new Date('2026-01-01'),
};

const departmentSummaryJson = {
  ...departmentSummary,
  created_at: departmentSummary.created_at.toISOString(),
  updated_at: departmentSummary.updated_at.toISOString(),
};

describe('department-routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.listDepartments.mockResolvedValue([]);
    mocked.createDepartment.mockResolvedValue(departmentRow());
    mocked.updateDepartment.mockResolvedValue(departmentRow());
    mocked.deleteDepartment.mockResolvedValue(undefined);
  });

  describe('GET /api/departments', () => {
    it('lists departments', async () => {
      mocked.listDepartments.mockResolvedValue([departmentSummary]);

      const res = await request(buildApp()).get('/api/departments');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ departments: [departmentSummaryJson] });
      expect(mocked.listDepartments).toHaveBeenCalled();
    });
  });

  describe('POST /api/departments', () => {
    it('creates a department with audit context', async () => {
      const res = await request(buildApp()).post('/api/departments').send({ name: 'Engineering' });

      expect(res.status).toBe(201);
      expect(res.body).toEqual(departmentRowJson);
      expect(mocked.createDepartment).toHaveBeenCalledWith({ name: 'Engineering' });
      expect(mocked.withAuditContext).toHaveBeenCalled();
    });

    it('returns 400 when name is missing', async () => {
      const res = await request(buildApp()).post('/api/departments').send({});

      expect(res.status).toBe(400);
      expect(mocked.createDepartment).not.toHaveBeenCalled();
    });
  });

  describe('PUT /api/departments/:id', () => {
    it('updates a department', async () => {
      const res = await request(buildApp()).put('/api/departments/dep-1').send({ name: 'R&D' });

      expect(res.status).toBe(200);
      expect(mocked.updateDepartment).toHaveBeenCalledWith('dep-1', {
        name: 'R&D',
        description: undefined,
        parentId: undefined,
      });
    });
  });

  describe('DELETE /api/departments/:id', () => {
    it('deletes a department', async () => {
      const res = await request(buildApp()).delete('/api/departments/dep-1');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ message: 'Department deleted' });
      expect(mocked.deleteDepartment).toHaveBeenCalledWith('dep-1');
    });
  });
});
