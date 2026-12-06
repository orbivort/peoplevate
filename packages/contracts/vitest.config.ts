import { defineConfig } from 'vitest/config';
import { sharedTestOptions } from '@peoplevate/vitest-config';

export default defineConfig({
  test: {
    // Contracts are pure data and pure functions, so no DOM or database.
    environment: 'node',
    include: ['src/**/*.test.ts'],
    ...sharedTestOptions,
    coverage: {
      // Provider/reporter come from the shared config.
      ...sharedTestOptions.coverage,
      reportsDirectory: './coverage',
      // Coverage gates the whole source tree, not only the files a test happens
      // to import: v5 removed `coverage.all`, so `include` is what makes an
      // untouched module count as 0% instead of vanishing from the report.
      include: ['src/**/*.ts'],
      // The barrel only re-exports its siblings; it has no behaviour of its own
      // (same exclusion as `src/index.ts` in the API package).
      exclude: ['src/index.ts', 'src/**/*.{test,spec}.ts'],
      // Thresholds sit below the current whole-tree baseline (last full run:
      // ~97% statements, ~97% lines, ~86% functions, ~75% branches) with a
      // safety margin so CI stays green. Raise them as coverage grows — do NOT
      // shrink the include list to game the percentage.
      thresholds: {
        lines: 90,
        functions: 80,
        statements: 90,
        branches: 70,
      },
    },
  },
});
