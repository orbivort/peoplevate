import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

/**
 * Loads the single repository-root `.env` for the API and its tooling.
 *
 * Side-effect import this module before anything that reads `process.env`
 * (`src/config/env.ts` validates on load). Resolving the root from
 * `import.meta.url` keeps it working from any cwd — the API server, Vitest
 * workers, the Prisma CLI and one-off scripts all share the same file.
 *
 * Test database routing: the suites must never touch the development database.
 * When `NODE_ENV=test`, `TEST_DATABASE_URL` is mapped onto `DATABASE_URL` —
 * provided no explicit `DATABASE_URL`/`INTEGRATION_DATABASE_URL` was already in
 * the real environment before the file was read (shell/CI overrides win).
 */
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

/** Absolute path of the root env file this module loads. */
export const rootEnvPath = resolve(repoRoot, '.env');

/**
 * Points `DATABASE_URL` at `TEST_DATABASE_URL` when running tests.
 *
 * `force` is for callers that run *after* the env file was loaded (Vitest
 * applies `envFile` before setup files), where the development `DATABASE_URL`
 * is already present and would otherwise look like an explicit override.
 * `INTEGRATION_DATABASE_URL` always wins so CI can target its own database.
 */
function routeTestDatabase(force: boolean): void {
  if (process.env.NODE_ENV !== 'test') return;
  if (process.env.INTEGRATION_DATABASE_URL) return;
  if (!process.env.TEST_DATABASE_URL) return;
  if (!force && process.env.DATABASE_URL) return;
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}

/**
 * Loads the root `.env` (dotenv never overrides existing variables) and routes
 * the test suites to `TEST_DATABASE_URL` unless an explicit URL was provided.
 */
export function loadRootEnv(): void {
  const explicitDatabaseUrl = process.env.DATABASE_URL;
  const explicitIntegrationUrl = process.env.INTEGRATION_DATABASE_URL;

  config({ path: rootEnvPath });

  if (!explicitDatabaseUrl && !explicitIntegrationUrl) {
    routeTestDatabase(false);
  }
}

/**
 * Explicitly re-routes a test process to `TEST_DATABASE_URL`.
 *
 * Import and call this from Vitest setup files: they run after Vitest has
 * loaded `envFile`, so the root file's development `DATABASE_URL` is already in
 * `process.env` and cannot be distinguished from a shell override anymore.
 */
export function useTestDatabase(): void {
  routeTestDatabase(true);
}

loadRootEnv();
