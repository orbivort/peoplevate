import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import js from '@eslint/js';
import boundaries from 'eslint-plugin-boundaries';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Shared ESLint flat config base for the peoplevate monorepo.
 *
 * Provides the common recommended presets, ignores, shared rules and the
 * architecture boundary policy so every package (apps and packages) stays
 * consistent and avoids duplicating boilerplate. Packages extend this via
 * `tseslint.config(...base, ...)`.
 */

/**
 * Repository root. Element patterns are matched relative to this path, so the
 * boundary policy works regardless of which package directory ESLint runs in.
 */
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export default tseslint.config(
  {
    ignores: [
      'dist',
      'coverage',
      'node_modules',
      // Prisma's generated client is not hand-written source.
      'generated',
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx,js,jsx}'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    files: ['**/*.{ts,tsx,js,jsx}'],
    plugins: { boundaries },
    settings: {
      'boundaries/root-path': repoRoot,
      // The plugin delegates resolution to the import resolvers; TypeScript
      // resolution is required for extensionless imports and `@/*` aliases.
      'import/resolver': {
        typescript: { alwaysTryTypes: true },
      },
      'boundaries/elements': [
        // Independently runnable applications (api, web, e2e). Anchored at the
        // repository root so the patterns work from any package directory.
        { type: 'app', pattern: 'apps/*', capture: ['app'], partialMatch: false },
        // Runtime-agnostic wire contracts shared by apps; imports nothing internal.
        { type: 'contracts', pattern: 'packages/contracts', partialMatch: false },
        // Dev-only tooling (eslint/vitest/tsconfig); must stay standalone.
        { type: 'tooling', pattern: 'packages/*', partialMatch: false },
      ],
    },
    rules: {
      // Dependency direction: apps may use packages, packages may never import
      // an app. Unlisted combinations are rejected by `default: 'disallow'`;
      // external npm packages are out of scope (`checkAllOrigins` defaults off).
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            {
              from: { element: { type: 'app' } },
              allow: { to: { element: { type: ['app', 'contracts', 'tooling'] } } },
            },
            {
              from: { element: { type: 'contracts' } },
              allow: { to: { element: { type: 'contracts' } } },
            },
            {
              from: { element: { type: 'tooling' } },
              allow: { to: { element: { type: 'tooling' } } },
            },
          ],
        },
      ],
    },
  },
);
