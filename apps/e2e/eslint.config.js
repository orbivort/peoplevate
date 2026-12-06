import globals from 'globals';
import tseslint from 'typescript-eslint';
import baseConfig from '@peoplevate/eslint-config';

/**
 * ESLint config for the Playwright E2E suite.
 *
 * Extends the shared monorepo base (recommended presets plus the
 * app/contracts/tooling boundary policy) and adds Node globals: the specs and
 * the orchestration script run under Node and read `process.env`, while the
 * browser page is only ever driven remotely, so `window`/`document` are not
 * expected here.
 *
 * Playwright writes `test-results/`, `playwright-report/` and `blob-report/`
 * next to the tests; those are generated artifacts, not source.
 */
export default tseslint.config(
  ...baseConfig,
  {
    ignores: ['test-results', 'playwright-report', 'blob-report', 'playwright/.cache'],
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      globals: globals.node,
      // Type-aware rules need the specs in a program; `tsconfig.json` includes
      // both the specs and `playwright.config.ts`.
      parserOptions: {
        project: ['./tsconfig.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // Plain scripts (`scripts/run-e2e.mjs`) are not part of the TS program.
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: {
      globals: globals.node,
    },
  },
);
