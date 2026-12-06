import { defineConfig } from 'vitest/config';
import { sharedTestOptions } from '@peoplevate/vitest-config';

/**
 * NOTE: no `resolve.alias` is declared for `#prisma`. The `imports` map in
 * package.json (`"#prisma": "./generated/prisma/client.ts"`) is resolved
 * natively by Vite/Vitest, so restating it here would be a second place to keep
 * in sync when the generated client moves.
 */
export default defineConfig({
  test: {
    environment: 'node',
    // `global-setup` imports `src/config/load-env.ts`, which loads the
    // repository-root `.env` so the suite can resolve TEST_DATABASE_URL
    // (falling back to DATABASE_URL) and the test secrets. Workers still get
    // DATABASE_URL from the per-worker setup (see src/test/integration/setup.ts).
    globalSetup: ['./src/test/integration/global-setup.ts'],
    setupFiles: ['./src/test/integration/setup.ts'],
    include: ['src/test/integration/**/*.integration.test.ts'],
    // A single test database is shared across the suite, so files must not run
    // in parallel workers against the same schema. `fileParallelism: false`
    // runs them serially; tests also reset the DB between cases.
    fileParallelism: false,
    // Shared retry/timeout, mock-isolation and coverage conventions.
    ...sharedTestOptions,
    // No retries here: a retried database test hides state left behind by the
    // previous test (or a real race in the suite), which is exactly what these
    // tests exist to catch.
    retry: 0,
  },
});
