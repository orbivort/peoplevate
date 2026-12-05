import { defineConfig } from 'vitest/config';
import { sharedTestOptions } from '@peoplevate/vitest-config';

export default defineConfig({
  test: {
    // Contracts are pure data and pure functions, so no DOM or database.
    environment: 'node',
    include: ['src/**/*.test.ts'],
    ...sharedTestOptions,
  },
});
