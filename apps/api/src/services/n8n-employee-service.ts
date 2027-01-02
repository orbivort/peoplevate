import { prisma } from '../config/prisma.js';
import { AuditAction, AuditEntity, type EmploymentStatus } from '#prisma';
import { HttpError } from '../utils/http-error.js';
import { logAuditEvent } from './audit-service.js';

/**
 * This projection is the entire data boundary for the n8n integration. Do not
 * add relations or columns here without reviewing the data classification in
 * docs/n8n-integration.md. No encrypted fields are selected or decrypted.
 */
const n8nEmployeeSelect = {
  id: true,
  employee_no: true,
  first_name: true,
  last_name: true,
  status: true,
  department: { select: { id: true, name: true } },
  position: { select: { id: true, name: true } },
} as const;

interface N8nEmployeeRow {
  id: string;
  employee_no: string;
  first_name: string;
  last_name: string;
  status: EmploymentStatus;
  department: { id: string; name: string };
  position: { id: string; name: string };
}

export interface N8nEmployeeRecord {
  employeeId: string;
  employeeNumber: string;
  name: { first: string; last: string };
  role: { id: string; name: string };
  department: { id: string; name: string };
  status: EmploymentStatus;
}

export interface N8nEmployeeFilters {
  employeeNumber?: string | undefined;
  departmentId?: string | undefined;
  roleId?: string | undefined;
  status?: EmploymentStatus | undefined;
  page: number;
  pageSize: number;
}

export interface N8nEmployeePage {
  employees: N8nEmployeeRecord[];
  total: number;
}

function serializeEmployee(row: N8nEmployeeRow): N8nEmployeeRecord {
  return {
    employeeId: row.id,
    employeeNumber: row.employee_no,
    name: { first: row.first_name, last: row.last_name },
    role: { id: row.position.id, name: row.position.name },
    department: { id: row.department.id, name: row.department.name },
    status: row.status,
  };
}

export async function listN8nEmployees(
  filters: N8nEmployeeFilters,
  credentialId: string,
): Promise<N8nEmployeePage> {
  const where = {
    deleted_at: null,
    ...(filters.employeeNumber !== undefined ? { employee_no: filters.employeeNumber } : {}),
    ...(filters.departmentId !== undefined ? { department_id: filters.departmentId } : {}),
    ...(filters.roleId !== undefined ? { position_id: filters.roleId } : {}),
    ...(filters.status !== undefined ? { status: filters.status } : {}),
  };

  const skip = (filters.page - 1) * filters.pageSize;
  const [rows, total] = await prisma.$transaction([
    prisma.employee.findMany({
      where,
      select: n8nEmployeeSelect,
      orderBy: [{ employee_no: 'asc' }, { id: 'asc' }],
      skip,
      take: filters.pageSize,
    }),
    prisma.employee.count({ where }),
  ]);

  const employees = rows.map(serializeEmployee);

  await logAuditEvent({
    actorId: null,
    actorName: `n8n:${credentialId}`,
    action: AuditAction.READ,
    entity: AuditEntity.EMPLOYEES,
    newValue: {
      source: 'n8n',
      operation: 'list',
      resultCount: employees.length,
      page: filters.page,
    },
  });

  return { employees, total };
}

export async function getN8nEmployee(
  employeeId: string,
  credentialId: string,
): Promise<N8nEmployeeRecord> {
  const row = await prisma.employee.findFirst({
    where: { id: employeeId, deleted_at: null },
    select: n8nEmployeeSelect,
  });

  if (!row) {
    throw new HttpError(404, 'Employee not found', 'not_found');
  }

  await logAuditEvent({
    actorId: null,
    actorName: `n8n:${credentialId}`,
    action: AuditAction.READ,
    entity: AuditEntity.EMPLOYEES,
    entityId: row.id,
    newValue: { source: 'n8n', operation: 'detail' },
  });

  return serializeEmployee(row);
}
