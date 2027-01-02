import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AuthMethod } from '#prisma';
import { loginRateLimiter, passwordChangeRateLimiter } from '../middleware/rate-limiter.js';
import { authenticate, getAuthUser } from '../middleware/auth.js';
import { withAuditContext } from '../utils/audit-context.js';
import {
  REFRESH_TOKEN_COOKIE,
  clearRefreshTokenCookie,
  getRefreshTokenFromRequest,
  setRefreshTokenCookie,
} from '../utils/auth-cookies.js';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import * as authService from '../services/auth-service.js';
import * as oidcService from '../services/oidc-service.js';

export const authRoutes: Router = Router();

// Re-exported for existing importers/tests; the definition now lives with the
// other auth cookie helpers in utils/auth-cookies.ts.
export { REFRESH_TOKEN_COOKIE };

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const resetRequestSchema = z.object({
  email: z.string().email(),
});

const resetSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(1),
});

const setupSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(1),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(1),
});

/**
 * Public login configuration for the SPA: which sign-in methods are available.
 * Never exposes the client secret, issuer or any credential.
 */
authRoutes.get('/providers', (_req: Request, res: Response) => {
  res.json({
    password: true,
    oidc: { enabled: oidcService.isOidcEnabled(), label: env.OIDC_LABEL },
  });
});

authRoutes.post(
  '/login',
  loginRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, password } = loginSchema.parse(req.body);
      const result = await authService.login(email, password, req.ip);
      // The refresh token is delivered via httpOnly cookie only — never in the
      // JSON body, so client-side JavaScript (and any XSS payload) cannot read it.
      setRefreshTokenCookie(res, result.refreshToken);
      res.json({ accessToken: result.accessToken, user: result.user });
    } catch (err) {
      next(err);
    }
  },
);

authRoutes.post('/refresh', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const refreshToken = getRefreshTokenFromRequest(req);
    if (!refreshToken) {
      res.status(401).json({ error: 'Refresh token missing' });
      return;
    }
    const result = await authService.refresh(refreshToken);
    // Rotation: replace the cookie with the newly issued refresh token.
    setRefreshTokenCookie(res, result.refreshToken);
    res.json({ accessToken: result.accessToken, user: result.user });
  } catch (err) {
    next(err);
  }
});

authRoutes.post('/logout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const refreshToken = getRefreshTokenFromRequest(req);
    let federatedLogoutUrl: string | undefined;
    if (refreshToken) {
      const authMethod = await authService.logout(refreshToken);
      if (authMethod === AuthMethod.OIDC) {
        federatedLogoutUrl = await oidcService.buildLogoutUrl();
      }
    }
    clearRefreshTokenCookie(res);
    res.json({
      message: 'Logged out',
      ...(federatedLogoutUrl ? { federatedLogoutUrl } : {}),
    });
  } catch (err) {
    next(err);
  }
});

authRoutes.post('/forgot-password', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email } = resetRequestSchema.parse(req.body);
    await authService.requestPasswordReset(email);
    res.json({ message: 'If the email exists, a reset link has been sent.' });
  } catch (err) {
    next(err);
  }
});

authRoutes.post('/reset-password', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { token, password } = resetSchema.parse(req.body);
    await authService.resetPassword(token, password);
    res.json({ message: 'Password reset successful' });
  } catch (err) {
    next(err);
  }
});

authRoutes.post('/setup', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { token, password } = setupSchema.parse(req.body);
    await authService.setupAccount(token, password);
    res.json({ message: 'Account activated successfully' });
  } catch (err) {
    next(err);
  }
});

authRoutes.post(
  '/change-password',
  authenticate,
  passwordChangeRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
      const authUser = getAuthUser(req);

      // Look up the current session's refresh token family to preserve it
      const currentToken = await prisma.refreshToken.findFirst({
        where: { user_id: authUser.userId },
        orderBy: { created_at: 'desc' },
        select: { family_id: true },
      });

      await withAuditContext(prisma, authUser.userId, authUser.email, async () => {
        await authService.changePassword({
          userId: authUser.userId,
          userEmail: authUser.email,
          currentPassword,
          newPassword,
          currentFamilyId: currentToken?.family_id ?? null,
        });
      });

      res.json({ message: 'Password changed successfully' });
    } catch (err) {
      next(err);
    }
  },
);
