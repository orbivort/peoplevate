import { z } from 'zod';
import { UserRole } from '#prisma';

/** Group → role mapping parsed from OIDC_ROLE_MAP. */
export type OidcRoleMap = Partial<Record<UserRole, string[]>>;

/**
 * Parses and validates the OIDC_ROLE_MAP JSON object (`{ "ADMIN": ["group"] }`).
 * Throws on malformed input; returns `{}` when unset. Roles are matched against
 * the Prisma `UserRole` enum so an unknown role key fails startup fast.
 */
export function parseOidcRoleMap(raw: string | undefined): OidcRoleMap {
  if (!raw || raw.trim() === '') return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('OIDC_ROLE_MAP must be valid JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('OIDC_ROLE_MAP must be a JSON object mapping roles to group name arrays');
  }

  const knownRoles = new Set<string>(Object.values(UserRole));
  const map: OidcRoleMap = {};
  for (const [role, groups] of Object.entries(parsed as Record<string, unknown>)) {
    if (!knownRoles.has(role)) {
      throw new Error(`OIDC_ROLE_MAP contains unknown role "${role}"`);
    }
    if (!Array.isArray(groups) || groups.some((g) => typeof g !== 'string' || g.trim() === '')) {
      throw new Error(`OIDC_ROLE_MAP["${role}"] must be an array of non-empty strings`);
    }
    const cleaned = (groups as string[]).map((g) => g.trim());
    if (cleaned.length > 0) map[role as UserRole] = cleaned;
  }
  return map;
}

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().default(4000),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),

    // When true, the backend is being driven by the end-to-end suite. The E2E
    // orchestrator runs many logins from a single machine (localhost), which would
    // otherwise trip the per-IP login rate limit and surface a misleading
    // "Too many login attempts" error. In E2E mode the login limiter is effectively
    // disabled so the suite can exercise real auth/RBAC flows without being throttled.
    E2E_MODE: z
      .string()
      .default('false')
      .transform((v) => v === 'true'),

    DATABASE_URL: z.string(),

    JWT_SECRET: z.string().min(32),
    JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
    JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),

    ARGON2_MEMORY_COST: z.coerce.number().default(19456),
    ARGON2_TIME_COST: z.coerce.number().default(2),
    ARGON2_PARALLELISM: z.coerce.number().default(1),

    PASSWORD_MIN_LENGTH: z.coerce.number().default(8),
    ACCOUNT_LOCKOUT_THRESHOLD: z.coerce.number().default(5),
    ACCOUNT_LOCKOUT_DURATION_MIN: z.coerce.number().default(15),

    LOGIN_RATE_LIMIT_PER_MIN: z.coerce.number().default(10),

    // Baseline per-IP request budget for all /api routes (see apiRateLimiter).
    API_RATE_LIMIT_PER_MIN: z.coerce.number().default(300),

    UPLOAD_DIR: z.string().default('./uploads'),
    MAX_FILE_SIZE_MB: z.coerce.number().default(25),

    // Directory where the backend writes log files (e.g. email.log). Resolved
    // relative to the backend working directory; the folder is created on startup
    // and is git-ignored.
    LOG_DIR: z.string().default('./logs'),

    PASSWORD_RESET_TOKEN_EXPIRY_HOURS: z.coerce.number().default(1),
    SETUP_TOKEN_EXPIRY_HOURS: z.coerce.number().default(24),

    // Email delivery strategy.
    //   real — deliver via SMTP using the SMTP_* variables below (production).
    //   mock — deliver to an in-process mailbox with zero network I/O (dev/test).
    EMAIL_MODE: z.enum(['real', 'mock']).default('real'),

    SMTP_HOST: z.string().default('localhost'),
    SMTP_PORT: z.coerce.number().default(587),
    SMTP_SECURE: z
      .string()
      .default('false')
      .transform((v) => v === 'true'),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    SMTP_FROM: z.string().default('noreply@peoplevate.local'),

    EXPIRY_CHECK_CRON_EXPRESSION: z.string().default('0 8 * * *'),

    TERMINATED_RECORD_RETENTION_YEARS: z.coerce.number().default(7),

    FIELD_ENCRYPTION_KEY: z.string().min(32),

    // Phase 2 — Workflow config
    ATTENDANCE_GRACE_MINUTES: z.coerce.number().default(5),
    ATTENDANCE_END_OF_BUSINESS: z.string().default('18:00'),
    NOTICE_PERIOD_MIN_DAYS: z.coerce.number().default(30),
    LEAVE_ACCRUAL_CRON_EXPRESSION: z.string().default('0 2 * * *'),
    DEACTIVATION_CHECK_CRON_EXPRESSION: z.string().default('0 3 * * *'),

    // Phase 2 — Performance: Probation cycle config
    PROBATION_DEFAULT_MONTHS: z.coerce.number().default(3),
    PROBATION_CYCLE_CRON_EXPRESSION: z.string().default('0 5 * * *'),
    PROBATION_AHEAD_DAYS: z.coerce.number().default(14),

    // GDPR Compliance - Data Subject Rights
    DSAR_SLA_DAYS: z.coerce.number().default(30),
    DSAR_REMINDER_DAYS: z.coerce.number().default(25),
    DPO_CONTACT_EMAIL: z.string().default('dpo@peoplevate.local'),

    // GDPR Compliance - Data Minimization
    IP_RETENTION_DAYS: z.coerce.number().default(90),

    // GDPR Compliance - Anomaly Detection
    ANOMALY_FAILED_LOGIN_THRESHOLD: z.coerce.number().default(20),
    ANOMALY_FAILED_LOGIN_WINDOW_MINUTES: z.coerce.number().default(15),
    ANOMALY_BULK_DOWNLOAD_THRESHOLD: z.coerce.number().default(50),
    ANOMALY_BULK_DOWNLOAD_WINDOW_MINUTES: z.coerce.number().default(60),

    // GDPR Compliance - Cron expressions
    RETENTION_PURGE_CRON_EXPRESSION: z.string().default('0 4 * * *'),
    DSAR_SLA_CRON_EXPRESSION: z.string().default('0 6 * * *'),
    BREACH_ESCALATION_CRON_EXPRESSION: z.string().default('0 * * * *'),

    // OIDC single sign-on (Keycloak). Disabled by default. When OIDC_ENABLED is
    // true the issuer, client credentials and redirect URI are mandatory and are
    // validated below (https except in non-production, same-origin with the SPA).
    OIDC_ENABLED: z
      .string()
      .default('false')
      .transform((v) => v === 'true'),
    OIDC_ISSUER_URL: z.string().optional(),
    OIDC_CLIENT_ID: z.string().optional(),
    OIDC_CLIENT_SECRET: z.string().optional(),
    OIDC_REDIRECT_URI: z.string().optional(),
    OIDC_POST_LOGOUT_REDIRECT_URI: z.string().optional(),
    // Space-separated scopes requested at the authorization endpoint.
    OIDC_SCOPES: z.string().default('openid profile email'),
    // Dot-path of the claim carrying the user's groups/roles (e.g. "groups" or
    // "realm_access.roles").
    OIDC_ROLES_CLAIM: z.string().default('groups'),
    // JSON object mapping a Peoplevate role to the Keycloak groups that grant it:
    // {"ADMIN":["pv-admins"],"HR_MANAGER":["pv-hr"],"MANAGER":["pv-managers"]}.
    OIDC_ROLE_MAP: z.string().optional(),
    OIDC_LABEL: z.string().default('Sign in with Keycloak'),
    OIDC_CLOCK_TOLERANCE_SEC: z.coerce.number().int().min(0).max(600).default(60),
  })
  .superRefine((data, ctx) => {
    // Fail closed on the shipped development defaults: the example file's
    // placeholders are long enough to pass the length checks, so a careless
    // `cp .env.example .env` would otherwise start production with publicly
    // known signing/encryption keys and the default database password.
    if (data.NODE_ENV === 'production') {
      const isPlaceholder = (value: string): boolean =>
        /^(replace-with-|change-?me)/i.test(value.trim());
      for (const field of ['JWT_SECRET', 'FIELD_ENCRYPTION_KEY'] as const) {
        if (isPlaceholder(data[field])) {
          ctx.addIssue({
            code: 'custom',
            path: [field],
            message: `${field} still contains the example placeholder; generate a unique value (openssl rand -hex 32)`,
          });
        }
      }
      try {
        const db = new URL(data.DATABASE_URL);
        if (decodeURIComponent(db.password) === 'peoplevate') {
          ctx.addIssue({
            code: 'custom',
            path: ['DATABASE_URL'],
            message: 'DATABASE_URL must not use the default development password in production',
          });
        }
      } catch {
        // Non-URL connection strings are validated by Prisma at connect time.
      }
    }

    if (!data.OIDC_ENABLED) return;

    const required = [
      'OIDC_ISSUER_URL',
      'OIDC_CLIENT_ID',
      'OIDC_CLIENT_SECRET',
      'OIDC_REDIRECT_URI',
    ] as const;
    for (const field of required) {
      if (!data[field]) {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: `${field} is required when OIDC_ENABLED=true`,
        });
      }
    }

    const originOf = (raw: string): string | null => {
      try {
        return new URL(raw).origin;
      } catch {
        return null;
      }
    };
    const spaOrigin = originOf(data.CORS_ORIGIN);

    if (data.OIDC_ISSUER_URL) {
      try {
        const issuer = new URL(data.OIDC_ISSUER_URL);
        if (issuer.username || issuer.password) {
          ctx.addIssue({
            code: 'custom',
            path: ['OIDC_ISSUER_URL'],
            message: 'OIDC_ISSUER_URL must not contain credentials',
          });
        }
        if (issuer.search || issuer.hash) {
          ctx.addIssue({
            code: 'custom',
            path: ['OIDC_ISSUER_URL'],
            message: 'OIDC_ISSUER_URL must not contain a query string or fragment',
          });
        }
        const secure = issuer.protocol === 'https:';
        const devHttp = issuer.protocol === 'http:' && data.NODE_ENV !== 'production';
        if (!secure && !devHttp) {
          ctx.addIssue({
            code: 'custom',
            path: ['OIDC_ISSUER_URL'],
            message: 'OIDC_ISSUER_URL must use https (http is only allowed outside production)',
          });
        }
      } catch {
        ctx.addIssue({
          code: 'custom',
          path: ['OIDC_ISSUER_URL'],
          message: 'OIDC_ISSUER_URL must be a valid absolute URL',
        });
      }
    }

    const checkSameOrigin = (field: 'OIDC_REDIRECT_URI' | 'OIDC_POST_LOGOUT_REDIRECT_URI') => {
      const raw = data[field];
      if (!raw) return;
      const origin = originOf(raw);
      let parsed: URL;
      try {
        parsed = new URL(raw);
      } catch {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: `${field} must be a valid absolute URL`,
        });
        return;
      }
      if (data.NODE_ENV === 'production' && parsed.protocol !== 'https:') {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: `${field} must use https in production`,
        });
        return;
      }
      if (!spaOrigin) {
        ctx.addIssue({
          code: 'custom',
          path: ['CORS_ORIGIN'],
          message: 'CORS_ORIGIN must be a valid URL when OIDC redirect URIs are configured',
        });
        return;
      }
      if (origin !== spaOrigin) {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: `${field} must share the CORS_ORIGIN origin (${spaOrigin})`,
        });
      }
    };
    checkSameOrigin('OIDC_REDIRECT_URI');
    checkSameOrigin('OIDC_POST_LOGOUT_REDIRECT_URI');

    try {
      parseOidcRoleMap(data.OIDC_ROLE_MAP);
    } catch (err) {
      ctx.addIssue({
        code: 'custom',
        path: ['OIDC_ROLE_MAP'],
        message: err instanceof Error ? err.message : 'OIDC_ROLE_MAP is invalid',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
