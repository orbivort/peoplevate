import crypto from 'node:crypto';
import type { ErrorRequestHandler, Request, Response, NextFunction } from 'express';
import type { ZodError } from 'zod';
import { Prisma } from '#prisma';
import { HttpError } from '../utils/http-error.js';
import { logger } from '../config/logger.js';

/**
 * Every n8n endpoint is non-cacheable, including errors and credential
 * issuance responses. This runs before authentication so early failures carry
 * the same headers.
 */
export function n8nResponseContext(_req: Request, res: Response, next: NextFunction): void {
  res.locals.requestId = crypto.randomUUID();
  res.set({
    'Cache-Control': 'no-store',
    Pragma: 'no-cache',
  });
  next();
}

export function getRequestId(res: Response): string {
  return typeof res.locals.requestId === 'string' ? res.locals.requestId : 'unknown';
}

/**
 * Return only schema field names, never unknown keys or submitted values.
 */
export function knownZodFields(error: ZodError, allowed: readonly string[]): string[] {
  const allowedSet = new Set(allowed);
  const fields = new Set<string>();

  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === 'string' && allowedSet.has(field)) {
      fields.add(field);
    }
  }

  return [...fields];
}

export function sendValidationError(res: Response, fields: readonly string[]): void {
  res.status(400).json({
    error: 'Invalid request',
    code: 'invalid_request',
    ...(fields.length > 0 ? { fields } : {}),
    requestId: getRequestId(res),
  });
}

/**
 * These routes must not use the global error handler: it logs raw error
 * messages and stacks, which can include database parameters or request
 * values. Log only non-sensitive correlation and classification fields.
 */
export function createN8nErrorHandler(surface: 'credentials' | 'directory'): ErrorRequestHandler {
  return (err, req: Request, res: Response, _next): void => {
    const requestId = getRequestId(res);
    const credential = (req as Request & { n8nCredential?: { id: string } }).n8nCredential;

    let status = 500;
    let code = 'internal_error';
    let message = 'Internal server error';

    if (err instanceof HttpError && err.statusCode >= 400 && err.statusCode < 500) {
      status = err.statusCode;
      const safe = {
        400: { code: 'invalid_request', message: 'Invalid request' },
        401: { code: 'unauthorized', message: 'Authentication required' },
        403: { code: 'forbidden', message: 'Forbidden' },
        404: { code: 'not_found', message: 'Resource not found' },
        409: { code: 'conflict', message: 'Request conflict' },
        429: { code: 'rate_limited', message: 'Too many requests' },
      }[status] ?? { code: 'request_error', message: 'Request failed' };
      code = safe.code;
      message = safe.message;
    }

    if (status >= 500) {
      const route = (req as unknown as { route?: { path?: unknown } }).route;
      const routePath = typeof route?.path === 'string' ? route.path : '';
      const prismaCode = err instanceof Prisma.PrismaClientKnownRequestError ? err.code : undefined;

      logger.error('n8n request failed', {
        surface,
        requestId,
        route: `${req.method} ${req.baseUrl}${routePath}`,
        ...(credential ? { credentialId: credential.id } : {}),
        errorName: err instanceof Error ? err.name : 'UnknownError',
        ...(prismaCode ? { prismaCode } : {}),
      });
    }

    res.status(status).json({ error: message, code, requestId });
  };
}
