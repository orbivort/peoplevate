import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { UserRole } from '#prisma';
import { authenticate, getAuthUser } from '../middleware/auth.js';
import { requireRoles } from '../middleware/rbac.js';
import {
  createN8nErrorHandler,
  knownZodFields,
  n8nResponseContext,
  sendValidationError,
} from '../middleware/n8n-response.js';
import {
  N8N_DEFAULT_EXPIRY_DAYS,
  N8N_MAX_EXPIRY_DAYS,
  createN8nCredential,
  listN8nCredentials,
  revokeN8nCredential,
} from '../services/n8n-credential-service.js';

export const n8nCredentialRoutes: Router = Router();

const createSchema = z
  .object({
    label: z.string().trim().min(1).max(80).optional(),
    expiresInDays: z.number().int().min(1).max(N8N_MAX_EXPIRY_DAYS).optional(),
  })
  .strict();

const CREATE_FIELDS = ['label', 'expiresInDays'] as const;

n8nCredentialRoutes.use(n8nResponseContext);
n8nCredentialRoutes.use(authenticate);
n8nCredentialRoutes.use(requireRoles(UserRole.ADMIN));

n8nCredentialRoutes.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const credentials = await listN8nCredentials();
    res.json({ credentials });
  } catch (err) {
    next(err);
  }
});

n8nCredentialRoutes.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = createSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      sendValidationError(res, knownZodFields(parsed.error, CREATE_FIELDS));
      return;
    }

    const user = getAuthUser(req);
    const result = await createN8nCredential({
      label: parsed.data.label,
      expiresInDays: parsed.data.expiresInDays ?? N8N_DEFAULT_EXPIRY_DAYS,
      createdById: user.userId,
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

n8nCredentialRoutes.post('/:id/revoke', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsedId = z.string().uuid().safeParse(req.params.id);
    if (!parsedId.success) {
      sendValidationError(res, ['id']);
      return;
    }

    const user = getAuthUser(req);
    const { credential } = await revokeN8nCredential(parsedId.data, user.userId);
    res.json({ credential });
  } catch (err) {
    next(err);
  }
});

n8nCredentialRoutes.use(createN8nErrorHandler('credentials'));
