import type { Request, Response, NextFunction } from 'express';
import { resolveActiveN8nCredential } from '../services/n8n-credential-service.js';
import { getRequestId } from './n8n-response.js';

export interface N8nAuthenticatedRequest extends Request {
  n8nCredential?: { id: string };
}

/**
 * Machine authentication for the fixed n8n directory surface. This accepts
 * only an n8n bearer key; user JWTs are handled by the separate `authenticate`
 * middleware and are never accepted here.
 */
export async function authenticateN8nCredential(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authorization = req.headers.authorization;
    if (!authorization?.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Invalid or missing credential',
        code: 'unauthorized',
        requestId: getRequestId(res),
      });
      return;
    }

    const credential = await resolveActiveN8nCredential(authorization.slice(7));
    if (!credential) {
      res.status(401).json({
        error: 'Invalid or missing credential',
        code: 'unauthorized',
        requestId: getRequestId(res),
      });
      return;
    }

    (req as N8nAuthenticatedRequest).n8nCredential = credential;
    next();
  } catch (err) {
    next(err);
  }
}

export function getN8nCredential(req: Request): { id: string } {
  const credential = (req as N8nAuthenticatedRequest).n8nCredential;
  if (!credential) {
    throw new Error('n8n credential not found. Ensure the n8n auth middleware is applied.');
  }
  return credential;
}
