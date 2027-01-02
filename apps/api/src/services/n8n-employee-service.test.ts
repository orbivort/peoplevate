import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditAction, AuditEntity, EmploymentStatus } from '#prisma';

vi.mock('../config/prisma.js', () => ({
  prisma: {
    employee: {
      findMany: vi.fn(),
      count: vi.fn(),
      findFirst: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock('./audit-service.js', () => ({
  logAuditEvent: vi.fn(),
}));

import { prisma } from '../config/prisma.js';
import { logAuditEvent } from './audit-service.js';
import { getN8nEmployee, listN8nEmployees } from './n8n-employee-service.js';

const mocked = {
  findMany: vi.mocked(prisma.employee.findMany),
  count: vi.mocked(prisma.employee.count),
  findFirst: vi.mocked(prisma.employee.findFirst),
  transaction: vi.mocked(prisma.$transaction),
  logAuditEvent: vi.mocked(logAuditEvent),
};

const departmentId = '00000000-0000-4000-8000-000000000001';
const positionId = '00000000-0000-4000-8000-000000000002';
const employeeId = '00000000-0000-4000-8000-000000000003';

// Includes fields that must never reach the serializer. The real query does
// not select them; this fixture also proves the explicit output mapping.
const row = {
  id: employeeId,
  employee_no: 'EMP-2027-0001',
  first_name: 'Ada',
  last_name: 'Lovelace',
  status: EmploymentStatus.ACTIVE,
  department: { id: departmentId, name: 'Engineering' },
  position: { id: positionId, name: 'Staff Engineer' },
  email: 'ada@example.invalid',
  phone: '+10000000000',
  address: '1 Secret Street',
  national_id_encrypted: 'encrypted-id',
  salary_encrypted: 'encrypted-salary',
};

const expectedEmployee = {
  employeeId,
  employeeNumber: 'EMP-2027-0001',
  name: { first: 'Ada', last: 'Lovelace' },
  role: { id: positionId, name: 'Staff Engineer' },
  department: { id: departmentId, name: 'Engineering' },
  status: EmploymentStatus.ACTIVE,
};

describe('n8n-employee-service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.transaction.mockImplementation(async (queries: unknown) => {
      if (!Array.isArray(queries)) {
        throw new Error('unexpected transaction form');
      }
      return Promise.all(queries);
    });
    mocked.findMany.mockResolvedValue([row] as never);
    mocked.count.mockResolvedValue(1);
    mocked.logAuditEvent.mockResolvedValue(undefined);
  });

  it('selects and returns only the allowlisted employee fields', async () => {
    const result = await listN8nEmployees(
      {
        employeeNumber: 'EMP-2027-0001',
        departmentId,
        roleId: positionId,
        status: EmploymentStatus.ACTIVE,
        page: 2,
        pageSize: 10,
      },
      'credential-1',
    );

    expect(mocked.findMany).toHaveBeenCalledWith({
      where: {
        deleted_at: null,
        employee_no: 'EMP-2027-0001',
        department_id: departmentId,
        position_id: positionId,
        status: EmploymentStatus.ACTIVE,
      },
      select: {
        id: true,
        employee_no: true,
        first_name: true,
        last_name: true,
        status: true,
        department: { select: { id: true, name: true } },
        position: { select: { id: true, name: true } },
      },
      orderBy: [{ employee_no: 'asc' }, { id: 'asc' }],
      skip: 10,
      take: 10,
    });
    expect(mocked.count).toHaveBeenCalledWith({
      where: {
        deleted_at: null,
        employee_no: 'EMP-2027-0001',
        department_id: departmentId,
        position_id: positionId,
        status: EmploymentStatus.ACTIVE,
      },
    });
    expect(result.total).toBe(1);
    expect(result.employees).toEqual([expectedEmployee]);
    expect(Object.keys(result.employees[0]!)).toEqual([
      'employeeId',
      'employeeNumber',
      'name',
      'role',
      'department',
      'status',
    ]);
    expect(result.employees[0]).not.toHaveProperty('email');
    expect(result.employees[0]).not.toHaveProperty('salary');
  });

  it('audits a list read without storing filters or employee data', async () => {
    await listN8nEmployees({ page: 1, pageSize: 50 }, 'credential-1');

    expect(mocked.logAuditEvent).toHaveBeenCalledWith({
      actorId: null,
      actorName: 'n8n:credential-1',
      action: AuditAction.READ,
      entity: AuditEntity.EMPLOYEES,
      newValue: { source: 'n8n', operation: 'list', resultCount: 1, page: 1 },
    });
  });

  it('omits optional filters when they are not supplied', async () => {
    await listN8nEmployees({ page: 1, pageSize: 50 }, 'credential-1');

    expect(mocked.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { deleted_at: null },
        skip: 0,
        take: 50,
      }),
    );
  });

  it('returns one allowlisted record and audits its detail read', async () => {
    mocked.findFirst.mockResolvedValue(row as never);

    const result = await getN8nEmployee(employeeId, 'credential-1');

    expect(mocked.findFirst).toHaveBeenCalledWith({
      where: { id: employeeId, deleted_at: null },
      select: {
        id: true,
        employee_no: true,
        first_name: true,
        last_name: true,
        status: true,
        department: { select: { id: true, name: true } },
        position: { select: { id: true, name: true } },
      },
    });
    expect(result).toEqual(expectedEmployee);
    expect(mocked.logAuditEvent).toHaveBeenCalledWith({
      actorId: null,
      actorName: 'n8n:credential-1',
      action: AuditAction.READ,
      entity: AuditEntity.EMPLOYEES,
      entityId: employeeId,
      newValue: { source: 'n8n', operation: 'detail' },
    });
  });

  it('does not resolve a read if its audit insert fails', async () => {
    mocked.logAuditEvent.mockRejectedValue(new Error('audit unavailable'));

    await expect(listN8nEmployees({ page: 1, pageSize: 50 }, 'credential-1')).rejects.toThrow(
      'audit unavailable',
    );
  });

  it('does not audit a missing or soft-deleted employee', async () => {
    mocked.findFirst.mockResolvedValue(null);

    await expect(getN8nEmployee(employeeId, 'credential-1')).rejects.toMatchObject({
      statusCode: 404,
      code: 'not_found',
    });
    expect(mocked.logAuditEvent).not.toHaveBeenCalled();
  });
});
