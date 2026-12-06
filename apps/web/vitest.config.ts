import { defineConfig, mergeConfig } from 'vitest/config';
import { sharedTestOptions } from '@peoplevate/vitest-config';
import appConfig from './vite.config';

/**
 * Vitest configuration for the frontend.
 *
 * The application config is reused instead of restated: that keeps the `@`
 * alias, the React/Tailwind plugins, `envDir` (the repository-root `.env`) and
 * the `__USE_MOCK__` define identical between `vite`, `vite build` and the test
 * runner. Only test-specific concerns live here.
 */
export default mergeConfig(
  appConfig({ command: 'serve', mode: 'test' }),
  defineConfig({
    test: {
      // Frontend tests run against React components, so a DOM-like environment is required.
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      // Co-locate test files next to the source they exercise. Tests import
      // vitest APIs explicitly rather than relying on global injection.
      include: ['src/**/*.{test,spec}.{ts,tsx}'],
      css: false,
      // Shared retry/timeout and coverage provider/reporter conventions.
      ...sharedTestOptions,
      coverage: {
        // Provider/reporter come from the shared config.
        ...sharedTestOptions.coverage,
        reportsDirectory: './coverage',
        // Coverage gates the whole source tree (last full run: ~92% lines,
        // ~83% branches, ~87% functions). Thresholds sit below that baseline
        // with a safety margin so CI stays green, and should be raised as
        // coverage grows — do NOT shrink the include list to game the
        // percentage.
        include: ['src/**/*.{ts,tsx}'],
        exclude: [
          'src/main.tsx',
          'src/router.tsx',
          'src/vite-env.d.ts',
          'src/types/**',
          'src/**/*.{test,spec}.{ts,tsx}',
          'src/test/**',
          'src/mocks/**',
          'src/components/layout/mock-mode-banner.tsx',
        ],
        thresholds: {
          lines: 80,
          functions: 80,
          statements: 80,
          branches: 80,
        },
      },
    },
  }),
);
