import { describe, expect, it } from 'vitest';
import { envSchema } from './env.js';

const base = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  JWT_SECRET: 'a'.repeat(32),
  FIELD_ENCRYPTION_KEY: 'b'.repeat(32),
  CORS_ORIGIN: 'https://peoplevate.example.com',
};

const enabled = {
  ...base,
  OIDC_ENABLED: 'true',
  OIDC_ISSUER_URL: 'https://keycloak.example.com/realms/peoplevate',
  OIDC_CLIENT_ID: 'peoplevate',
  OIDC_CLIENT_SECRET: 'client-secret',
  OIDC_REDIRECT_URI: 'https://peoplevate.example.com/api/auth/oidc/callback',
  OIDC_POST_LOGOUT_REDIRECT_URI: 'https://peoplevate.example.com/login',
  OIDC_ROLE_MAP: '{"ADMIN":["pv-admins"],"MANAGER":["pv-managers"]}',
};

describe('envSchema OIDC validation', () => {
  it('defaults OIDC to disabled without requiring any OIDC variable', () => {
    const result = envSchema.safeParse(base);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.OIDC_ENABLED).toBe(false);
      expect(result.data.OIDC_LABEL).toBe('Sign in with Keycloak');
      expect(result.data.OIDC_CLOCK_TOLERANCE_SEC).toBe(60);
    }
  });

  it('accepts a complete https configuration', () => {
    const result = envSchema.safeParse(enabled);
    expect(result.success).toBe(true);
  });

  it('requires issuer, client id, secret and redirect URI when enabled', () => {
    const result = envSchema.safeParse({ ...base, OIDC_ENABLED: 'true' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fields = result.error.issues.map((i) => i.path.join('.'));
      expect(fields).toContain('OIDC_ISSUER_URL');
      expect(fields).toContain('OIDC_CLIENT_ID');
      expect(fields).toContain('OIDC_CLIENT_SECRET');
      expect(fields).toContain('OIDC_REDIRECT_URI');
    }
  });

  it('rejects plain http issuer in production but allows it outside production', () => {
    const httpConfig = {
      ...enabled,
      NODE_ENV: 'production',
      OIDC_ISSUER_URL: 'http://keycloak.internal/realms/peoplevate',
    };
    expect(envSchema.safeParse(httpConfig).success).toBe(false);
    expect(envSchema.safeParse({ ...httpConfig, NODE_ENV: 'development' }).success).toBe(true);
  });

  it('rejects non-https redirect URIs in production but allows them outside production', () => {
    const httpConfig = {
      ...enabled,
      NODE_ENV: 'production',
      CORS_ORIGIN: 'http://peoplevate.example.com',
      OIDC_REDIRECT_URI: 'http://peoplevate.example.com/api/auth/oidc/callback',
      OIDC_POST_LOGOUT_REDIRECT_URI: 'http://peoplevate.example.com/login',
    };
    expect(envSchema.safeParse(httpConfig).success).toBe(false);
    expect(envSchema.safeParse({ ...httpConfig, NODE_ENV: 'development' }).success).toBe(true);
  });

  it('rejects an issuer URL with credentials, query or fragment', () => {
    for (const issuer of [
      'https://user:pass@keycloak.example.com/realms/x',
      'https://keycloak.example.com/realms/x?foo=bar',
      'https://keycloak.example.com/realms/x#frag',
    ]) {
      expect(envSchema.safeParse({ ...enabled, OIDC_ISSUER_URL: issuer }).success).toBe(false);
    }
  });

  it('rejects redirect and post-logout URIs on another origin than CORS_ORIGIN', () => {
    expect(
      envSchema.safeParse({
        ...enabled,
        OIDC_REDIRECT_URI: 'https://evil.example.com/api/auth/oidc/callback',
      }).success,
    ).toBe(false);
    expect(
      envSchema.safeParse({
        ...enabled,
        OIDC_POST_LOGOUT_REDIRECT_URI: 'https://evil.example.com/login',
      }).success,
    ).toBe(false);
  });

  it('rejects malformed or unknown-role role maps', () => {
    expect(envSchema.safeParse({ ...enabled, OIDC_ROLE_MAP: 'not-json' }).success).toBe(false);
    expect(
      envSchema.safeParse({ ...enabled, OIDC_ROLE_MAP: '{"SUPERUSER":["group"]}' }).success,
    ).toBe(false);
    expect(
      envSchema.safeParse({ ...enabled, OIDC_ROLE_MAP: '{"ADMIN":"not-an-array"}' }).success,
    ).toBe(false);
    expect(envSchema.safeParse({ ...enabled, OIDC_ROLE_MAP: '{"ADMIN":[""]}' }).success).toBe(
      false,
    );
  });
});

describe('envSchema production secret validation', () => {
  it('rejects the example placeholder JWT_SECRET and FIELD_ENCRYPTION_KEY in production', () => {
    const placeholder = 'replace-with-openssl-rand-hex-32-at-least-32-chars';
    for (const key of ['JWT_SECRET', 'FIELD_ENCRYPTION_KEY'] as const) {
      const result = envSchema.safeParse({
        ...base,
        NODE_ENV: 'production',
        [key]: placeholder,
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.map((i) => i.path.join('.'))).toContain(key);
      }
    }
  });

  it('allows placeholder secrets outside production', () => {
    const result = envSchema.safeParse({
      ...base,
      NODE_ENV: 'development',
      JWT_SECRET: 'replace-with-openssl-rand-hex-32-at-least-32-chars',
    });
    expect(result.success).toBe(true);
  });

  it('rejects the default development database password in production', () => {
    const result = envSchema.safeParse({
      ...base,
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://peoplevate:peoplevate@db:5432/peoplevate?schema=public',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((i) => i.path.join('.'))).toContain('DATABASE_URL');
    }
  });

  it('accepts unique production secrets and a non-default database password', () => {
    expect(envSchema.safeParse({ ...base, NODE_ENV: 'production' }).success).toBe(true);
  });
});
