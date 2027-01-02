import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { EmploymentStatus } from '#prisma';
import { authenticateN8nCredential, getN8nCredential } from '../middleware/n8n-credential-auth.js';
import {
  createN8nErrorHandler,
  knownZodFields,
  n8nResponseContext,
  sendValidationError,
} from '../middleware/n8n-response.js';
import { n8nCredentialRateLimiter } from '../middleware/rate-limiter.js';
import { getN8nEmployee, listN8nEmployees } from '../services/n8n-employee-service.js';

export const n8nIntegrationRoutes: Router = Router();

const MAX_PAGE = 1000;
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

const listQuerySchema = z
  .object({
    employeeNumber: z
      .string()
      .regex(/^EMP-\d{4}-\d{4,}$/)
      .optional(),
    departmentId: z.string().uuid().optional(),
    roleId: z.string().uuid().optional(),
    status: z.nativeEnum(EmploymentStatus).optional(),
    page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  })
  .strict();

const LIST_FIELDS = [
  'employeeNumber',
  'departmentId',
  'roleId',
  'status',
  'page',
  'pageSize',
] as const;

n8nIntegrationRoutes.use(n8nResponseContext);
n8nIntegrationRoutes.use(authenticateN8nCredential);
n8nIntegrationRoutes.use(n8nCredentialRateLimiter);

n8nIntegrationRoutes.get('/employees', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = listQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      sendValidationError(res, knownZodFields(parsed.error, LIST_FIELDS));
      return;
    }

    const credential = getN8nCredential(req);
    const { page, pageSize } = parsed.data;
    const result = await listN8nEmployees(
      {
        employeeNumber: parsed.data.employeeNumber,
        departmentId: parsed.data.departmentId,
        roleId: parsed.data.roleId,
        status: parsed.data.status,
        page,
        pageSize,
      },
      credential.id,
    );

    res.json({
      data: result.employees,
      pagination: {
        page,
        pageSize,
        total: result.total,
        totalPages: Math.ceil(result.total / pageSize),
      },
    });
  } catch (err) {
    next(err);
  }
});

n8nIntegrationRoutes.get(
  '/employees/:employeeId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsedId = z.string().uuid().safeParse(req.params.employeeId);
      if (!parsedId.success) {
        sendValidationError(res, ['employeeId']);
        return;
      }

      const credential = getN8nCredential(req);
      const employee = await getN8nEmployee(parsedId.data, credential.id);
      res.json({ data: employee });
    } catch (err) {
      next(err);
    }
  },
);

n8nIntegrationRoutes.use(createN8nErrorHandler('directory'));
