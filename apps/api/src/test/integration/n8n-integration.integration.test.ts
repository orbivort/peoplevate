/**
 * End-to-end n8n coverage against the real Express app and PostgreSQL. No
 * routes, middleware, services or Prisma calls are mocked.
 *
 * Run in isolation:
 *   pnpm db:up && pnpm test:integration:n8n
 *
 * The integration setup resolves the dedicated test database from
 * INTEGRATION_DATABASE_URL, TEST_DATABASE_URL or DATABASE_URL (refusing the
 * development database) and applies migrations. Every test resets the test
 * tables, and the suite resets them again before disconnecting.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import {
  AuditAction,
  AuditEntity,
  EmploymentStatus,
  EmploymentType,
  Gender,
  UserRole,
} from '#prisma';
import { hashToken } from '../../utils/token.js';
import {
  createTestApp,
  createUser,
  disconnectDb,
  loginForToken,
  prisma,
  resetDatabase,
} from './helpers.js';

const SENSITIVE = {
  email: 'private-person@example.invalid',
  phone: '+15550101010',
  address: '42 Hidden Lane',
  nationalId: 'NATIONAL-ID-SENTINEL',
  salary: 'SALARY-SENTINEL',
  emergencyName: 'EMERGENCY-CONTACT-SENTINEL',
  emergencyRelationship: 'EMERGENCY-RELATIONSHIP-SENTINEL',
  emergencyPhone: '+15550909090',
  avatar: 'https://files.example.invalid/avatar-sentinel.png',
};

async function issueKey(app: Express, token: string, label = 'Integration directory') {
  const res = await request(app)
    .post('/api/n8n-credentials')
    .set('Authorization', `Bearer ${token}`)
    .send({ label });
  expect(res.status).toBe(201);
  return res.body as {
    key: string;
    credential: { id: string; keyPrefix: string; status: string };
  };
}

async function seedDirectory() {
  const admin = await createUser({
    role: UserRole.ADMIN,
    email: 'integration-admin@example.invalid',
  });
  const token = await loginForToken(app, admin.email, admin.password);

  const engineering = await prisma.department.create({ data: { name: 'Engineering' } });
  const research = await prisma.department.create({ data: { name: 'Research' } });
  const engineer = await prisma.position.create({
    data: { name: 'Staff Engineer', grade: 'L5', department_id: engineering.id },
  });
  const researcher = await prisma.position.create({
    data: { name: 'Principal Researcher', grade: 'L6', department_id: research.id },
  });

  const first = await prisma.employee.create({
    data: {
      employee_no: 'EMP-2027-0001',
      first_name: 'Ada',
      last_name: 'Lovelace',
      date_of_birth: new Date('1988-07-09T00:00:00.000Z'),
      gender: Gender.FEMALE,
      national_id_encrypted: SENSITIVE.nationalId,
      email: SENSITIVE.email,
      phone: SENSITIVE.phone,
      address: SENSITIVE.address,
      emergency_contact_name: SENSITIVE.emergencyName,
      emergency_contact_relationship: SENSITIVE.emergencyRelationship,
      emergency_contact_phone: SENSITIVE.emergencyPhone,
      department_id: engineering.id,
      position_id: engineer.id,
      hire_date: new Date('2024-01-15T00:00:00.000Z'),
      employment_type: EmploymentType.FULL_TIME,
      salary_encrypted: SENSITIVE.salary,
      status: EmploymentStatus.ACTIVE,
      avatar_url: SENSITIVE.avatar,
      user_id: admin.id,
    },
  });

  const second = await prisma.employee.create({
    data: {
      employee_no: 'EMP-2027-0002',
      first_name: 'Grace',
      last_name: 'Hopper',
      date_of_birth: new Date('1985-12-09T00:00:00.000Z'),
      gender: Gender.FEMALE,
      national_id_encrypted: SENSITIVE.nationalId,
      email: SENSITIVE.email,
      phone: SENSITIVE.phone,
      address: SENSITIVE.address,
      emergency_contact_name: SENSITIVE.emergencyName,
      emergency_contact_relationship: SENSITIVE.emergencyRelationship,
      emergency_contact_phone: SENSITIVE.emergencyPhone,
      department_id: research.id,
      position_id: researcher.id,
      hire_date: new Date('2023-03-01T00:00:00.000Z'),
      employment_type: EmploymentType.FULL_TIME,
      salary_encrypted: SENSITIVE.salary,
      status: EmploymentStatus.TERMINATED,
      avatar_url: SENSITIVE.avatar,
    },
  });

  const deleted = await prisma.employee.create({
    data: {
      employee_no: 'EMP-2027-0003',
      first_name: 'Deleted',
      last_name: 'Person',
      email: SENSITIVE.email,
      department_id: engineering.id,
      position_id: engineer.id,
      hire_date: new Date('2022-01-01T00:00:00.000Z'),
      employment_type: EmploymentType.FULL_TIME,
      salary_encrypted: SENSITIVE.salary,
      status: EmploymentStatus.ACTIVE,
      deleted_at: new Date(),
    },
  });

  return {
    admin,
    token,
    engineering,
    research,
    engineer,
    researcher,
    first,
    second,
    deleted,
  };
}

const app: Express = createTestApp();

describe('n8n employee directory integration', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    try {
      await resetDatabase();
    } finally {
      await disconnectDb();
    }
  });

  it('returns only the allowlisted fields and records no PII in read audit rows', async () => {
    const seeded = await seedDirectory();
    const issued = await issueKey(app, seeded.token);

    const list = await request(app)
      .get('/api/integrations/n8n/employees')
      .set('Authorization', `Bearer ${issued.key}`);

    expect(list.status).toBe(200);
    expect(list.headers['cache-control']).toBe('no-store');
    expect(list.body.pagination).toEqual({ page: 1, pageSize: 50, total: 2, totalPages: 1 });
    expect(list.body.data).toEqual([
      {
        employeeId: seeded.first.id,
        employeeNumber: seeded.first.employee_no,
        name: { first: 'Ada', last: 'Lovelace' },
        role: { id: seeded.engineer.id, name: 'Staff Engineer' },
        department: { id: seeded.engineering.id, name: 'Engineering' },
        status: EmploymentStatus.ACTIVE,
      },
      {
        employeeId: seeded.second.id,
        employeeNumber: seeded.second.employee_no,
        name: { first: 'Grace', last: 'Hopper' },
        role: { id: seeded.researcher.id, name: 'Principal Researcher' },
        department: { id: seeded.research.id, name: 'Research' },
        status: EmploymentStatus.TERMINATED,
      },
    ]);
    expect(
      list.body.data.map((employee: { employeeId: string }) => employee.employeeId),
    ).not.toContain(seeded.deleted.id);

    const serializedList = JSON.stringify(list.body);
    for (const value of Object.values(SENSITIVE)) {
      expect(serializedList).not.toContain(value);
    }
    expect(serializedList).not.toContain(seeded.admin.email);
    expect(serializedList).not.toContain('"ADMIN"');
    expect(serializedList).not.toContain('"L5"');

    const filtered = await request(app)
      .get('/api/integrations/n8n/employees')
      .query({
        employeeNumber: seeded.first.employee_no,
        departmentId: seeded.engineering.id,
        roleId: seeded.engineer.id,
        status: EmploymentStatus.ACTIVE,
        pageSize: 1,
      })
      .set('Authorization', `Bearer ${issued.key}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.pagination).toEqual({ page: 1, pageSize: 1, total: 1, totalPages: 1 });

    const detail = await request(app)
      .get(`/api/integrations/n8n/employees/${seeded.first.id}`)
      .set('Authorization', `Bearer ${issued.key}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.employeeId).toBe(seeded.first.id);
    expect(Object.keys(detail.body.data)).toEqual([
      'employeeId',
      'employeeNumber',
      'name',
      'role',
      'department',
      'status',
    ]);
    for (const value of Object.values(SENSITIVE)) {
      expect(JSON.stringify(detail.body)).not.toContain(value);
    }

    const missing = await request(app)
      .get(`/api/integrations/n8n/employees/${seeded.deleted.id}`)
      .set('Authorization', `Bearer ${issued.key}`);
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe('not_found');

    const readLogs = await prisma.auditLog.findMany({
      where: {
        action: AuditAction.READ,
        entity: AuditEntity.EMPLOYEES,
        actor_name: `n8n:${issued.credential.id}`,
      },
      orderBy: { timestamp: 'asc' },
    });
    expect(readLogs).toHaveLength(3);
    const listLog = readLogs.find(
      (log) => (log.new_value as { operation?: string } | null)?.operation === 'list',
    );
    expect(listLog?.new_value).toEqual({
      source: 'n8n',
      operation: 'list',
      resultCount: 2,
      page: 1,
    });
    const serializedAudit = JSON.stringify(readLogs);
    expect(serializedAudit).not.toContain(seeded.first.employee_no);
    for (const value of Object.values(SENSITIVE)) {
      expect(serializedAudit).not.toContain(value);
    }
    expect(serializedAudit).not.toContain(issued.key);
  });

  it('rejects missing, malformed and unknown credentials at the real endpoint', async () => {
    const seeded = await seedDirectory();
    const issued = await issueKey(app, seeded.token);

    const rejections = [
      await request(app).get('/api/integrations/n8n/employees'),
      await request(app)
        .get('/api/integrations/n8n/employees')
        .set('Authorization', 'Bearer not-a-real-key'),
      await request(app)
        .get('/api/integrations/n8n/employees')
        .set('Authorization', `Bearer pv_n8n_${'f'.repeat(64)}`),
    ];

    for (const res of rejections) {
      expect(res.status).toBe(401);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body).toEqual({
        error: 'Invalid or missing credential',
        code: 'unauthorized',
        requestId: expect.any(String),
      });
      expect(res.body).not.toHaveProperty('data');
      expect(JSON.stringify(res.body)).not.toContain('Ada');
    }

    const accepted = await request(app)
      .get('/api/integrations/n8n/employees')
      .set('Authorization', `Bearer ${issued.key}`);
    expect(accepted.status).toBe(200);
    expect(accepted.body.data).toHaveLength(2);
  });

  it('rejects invalid input without echoing the value', async () => {
    const seeded = await seedDirectory();
    const issued = await issueKey(app, seeded.token);
    const sentinel = 'private-person@example.invalid';

    const unknown = await request(app)
      .get('/api/integrations/n8n/employees')
      .query({ email: sentinel })
      .set('Authorization', `Bearer ${issued.key}`);
    expect(unknown.status).toBe(400);
    expect(JSON.stringify(unknown.body)).not.toContain(sentinel);
    expect(unknown.body).not.toHaveProperty('fields');

    const invalidStatus = await request(app)
      .get('/api/integrations/n8n/employees')
      .query({ status: sentinel })
      .set('Authorization', `Bearer ${issued.key}`);
    expect(invalidStatus.status).toBe(400);
    expect(invalidStatus.body.fields).toEqual(['status']);
    expect(JSON.stringify(invalidStatus.body)).not.toContain(sentinel);

    const invalidDetail = await request(app)
      .get('/api/integrations/n8n/employees/not-a-uuid')
      .set('Authorization', `Bearer ${issued.key}`);
    expect(invalidDetail.status).toBe(400);
    expect(invalidDetail.body.fields).toEqual(['employeeId']);
  });

  it('stores only a key hash, returns the key once and audits issuance without secrets', async () => {
    const seeded = await seedDirectory();
    const issued = await issueKey(app, seeded.token, 'PRIVATE-LABEL-SENTINEL');
    const stored = await prisma.n8nCredential.findUniqueOrThrow({
      where: { id: issued.credential.id },
    });

    expect(stored.key_hash).toBe(hashToken(issued.key));
    expect(stored.key_hash).not.toBe(issued.key);
    expect(JSON.stringify(stored)).not.toContain(issued.key);

    const list = await request(app)
      .get('/api/n8n-credentials')
      .set('Authorization', `Bearer ${seeded.token}`);
    expect(list.status).toBe(200);
    expect(JSON.stringify(list.body)).not.toContain(issued.key);
    expect(JSON.stringify(list.body)).not.toContain(stored.key_hash);
    expect(list.body.credentials[0]).toHaveProperty('keyPrefix');
    expect(list.body.credentials[0]).not.toHaveProperty('key');

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: {
        action: AuditAction.CREATE,
        entity: AuditEntity.INTEGRATION_CREDENTIALS,
        entity_id: issued.credential.id,
      },
    });
    expect(audit.actor_id).toBe(seeded.admin.id);
    expect(audit.actor_name).toBeNull();
    expect(audit.new_value).toHaveProperty('expiresAt');
    const serializedAudit = JSON.stringify(audit);
    expect(serializedAudit).not.toContain(issued.key);
    expect(serializedAudit).not.toContain(stored.key_hash);
    expect(serializedAudit).not.toContain('PRIVATE-LABEL-SENTINEL');

    const employee = await createUser({
      role: UserRole.EMPLOYEE,
      email: 'not-admin@example.invalid',
    });
    const employeeToken = await loginForToken(app, employee.email, employee.password);
    const forbidden = await request(app)
      .post('/api/n8n-credentials')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({});
    expect(forbidden.status).toBe(403);
  });

  it('rejects expired and revoked keys immediately and keeps auth boundaries separate', async () => {
    const seeded = await seedDirectory();
    const expiring = await issueKey(app, seeded.token);
    const revocable = await issueKey(app, seeded.token);

    await prisma.n8nCredential.update({
      where: { id: expiring.credential.id },
      data: { expires_at: new Date(Date.now() - 60_000) },
    });
    const expired = await request(app)
      .get('/api/integrations/n8n/employees')
      .set('Authorization', `Bearer ${expiring.key}`);
    expect(expired.status).toBe(401);

    const revoked = await request(app)
      .post(`/api/n8n-credentials/${revocable.credential.id}/revoke`)
      .set('Authorization', `Bearer ${seeded.token}`);
    expect(revoked.status).toBe(200);
    expect(revoked.body.credential.status).toBe('revoked');

    const afterRevoke = await request(app)
      .get('/api/integrations/n8n/employees')
      .set('Authorization', `Bearer ${revocable.key}`);
    expect(afterRevoke.status).toBe(401);

    const humanAtIntegration = await request(app)
      .get('/api/integrations/n8n/employees')
      .set('Authorization', `Bearer ${seeded.token}`);
    expect(humanAtIntegration.status).toBe(401);

    const keyAtHumanApi = await request(app)
      .get('/api/employees')
      .set('Authorization', `Bearer ${revocable.key}`);
    expect(keyAtHumanApi.status).toBe(401);

    const keyAtAdminApi = await request(app)
      .get('/api/n8n-credentials')
      .set('Authorization', `Bearer ${revocable.key}`);
    expect(keyAtAdminApi.status).toBe(401);
  });
});
