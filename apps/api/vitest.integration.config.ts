import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { sharedTestOptions } from '@peoplevate/vitest-config';

export default defineConfig({
  resolve: {
    alias: {
      // Match the `#prisma` import alias declared in package.json.
      '#prisma': fileURLToPath(new URL('./generated/prisma/client.ts', import.meta.url)),
    },
  },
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
    ...sharedTestOptions,
  },
});
