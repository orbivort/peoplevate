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
    // Backend tests exercise Node.js APIs (Express routes, services, utils),
    // so the plain `node` environment is the correct choice.
    environment: 'node',
    // `src/config/load-env.ts` (imported by the setup file) loads the single
    // repository-root `.env` and routes the suite to TEST_DATABASE_URL.
    setupFiles: ['./src/test/setup.ts'],
    // Co-locate test files next to the source they exercise. Tests import
    // vitest APIs explicitly rather than relying on global injection.
    include: ['src/**/*.{test,spec}.ts'],
    // Integration tests need a real Postgres (`peoplevate_test`) and run via
    // `test:integration` with a dedicated config, so exclude them from the
    // fast, hermetic unit suite.
    exclude: ['src/test/integration/**', 'src/**/*.integration.test.ts'],
    // Shared retry/timeout, mock-isolation and coverage conventions.
    ...sharedTestOptions,
    coverage: {
      // Provider/reporter come from the shared config.
      ...sharedTestOptions.coverage,
      reportsDirectory: './coverage',
      // Coverage gates the whole source tree. Thresholds reflect the current
      // whole-tree baseline (~90% stmts / 91% lines / 78% branches / 97% funcs,
      // see the last coverage report) with a safety margin so CI stays green.
      // Raise them as coverage grows — do NOT shrink the include list to game
      // the percentage.
      include: ['src/**/*.ts'],
      // The generated Prisma client lives in `generated/`, outside `src/`, so
      // the include above already keeps it out of the coverage figure.
      exclude: ['src/index.ts', 'src/**/*.{test,spec}.ts', 'src/test/**'],
      thresholds: {
        lines: 80,
        functions: 80,
        statements: 80,
        branches: 80,
      },
    },
  },
});
