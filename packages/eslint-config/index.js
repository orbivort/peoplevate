import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

/**
 * Shared ESLint flat config base for the peoplevate monorepo.
 *
 * Provides the common recommended presets, ignores, shared rules and the
 * architecture boundary policy so every package (apps and packages) stays
 * consistent and avoids duplicating boilerplate. Packages extend this via
 * `tseslint.config(...base, ...)`.
 *
 * Presets are spread as separate config objects and never merged through a
 * single `extends` entry: `extends` inside a config object replaces each
 * preset's own `files` scoping, which silently disables `no-undef` for
 * JavaScript and applies TypeScript rules to `.js` files.
 *
 * Type-aware rules are enabled by `recommendedTypeChecked`. They need a
 * TypeScript program, so every package with TypeScript must set
 * `languageOptions.parserOptions.project` (and `tsconfigRootDir`) in its own
 * config; packages without TypeScript never load the TypeScript parser.
 */

/**
 * Repository root. Element patterns are matched relative to this path, so the
 * boundary policy works regardless of which package directory ESLint runs in.
 */
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export default tseslint.config(
  {
    // Global ignores. `**/` keeps the patterns valid from any package
    // directory, because ESLint resolves `ignores` against the working
    // directory, not against this file. The set mirrors the build, cache and
    // test artifacts listed in the root `.gitignore`; ESLint 10 removed
    // `.eslintignore`, so this block is the single authoritative equivalent.
    ignores: [
      '**/dist/**',
      '**/build/**',
      '**/coverage/**',
      '**/.next/**',
      '**/out/**',
      '**/.vite/**',
      '**/.vitest/**',
      '**/test-results/**',
      '**/playwright-report/**',
      '**/blob-report/**',
      '**/playwright/.cache/**',
      '**/node_modules/**',
      // Prisma's generated client is not hand-written source.
      '**/generated/**',
    ],
  },
  js.configs.recommended,
  // `recommendedTypeChecked` already contains `recommended`, and both are
  // scoped to TypeScript files by the preset itself.
  ...tseslint.configs.recommendedTypeChecked,
  {
    // The type-checked preset is not scoped to TypeScript: its parser and rules
    // apply to every file. Switch the type-aware rules back off for plain
    // JavaScript, which has no program to read types from.
    files: ['**/*.{js,jsx,mjs,cjs}'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ['**/*.{ts,tsx,js,jsx}'],
    languageOptions: {
      // Node 24 implements ES2025; keep this in step with `target` in
      // `packages/tsconfig/base.json`.
      ecmaVersion: 2025,
      sourceType: 'module',
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          // Match the `_` convention for skipped destructured slots and rest
          // siblings, which TypeScript already ignores.
          destructuredArrayIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  {
    // Type-aware: must stay scoped to TypeScript, because the rule needs a
    // program and JavaScript files have none.
    files: ['**/*.{ts,tsx}'],
    rules: {
      // React event handlers are commonly async; React itself ignores the
      // returned promise, and the rule's other checks (returns, arguments,
      // variables) still apply.
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
      // The adapter layer coerces loosely typed wire values (`unknown`) into
      // strings. Narrowing those payload types is tracked separately; until
      // then the rule reports the debt without blocking CI.
      '@typescript-eslint/no-base-to-string': 'warn',
    },
  },
  {
    // Declaration files have no runtime program, so type-aware rules cannot
    // run against them.
    files: ['**/*.d.ts'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    // Tests use deliberately loose mocks (`any`) and assert on unbound methods.
    // The type-aware rules that assume production code would only add noise.
    files: ['**/*.{test,spec}.{ts,tsx}', '**/test/**', '**/tests/**', '**/mocks/**'],
    rules: {
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/no-misused-promises': 'off',
    },
  },
  // Switch off every rule that can disagree with Prettier. It must come after
  // the presets above so it can disable the stylistic rules they enable.
  eslintConfigPrettier,
  {
    files: ['**/*.{ts,tsx,js,jsx}'],
    plugins: { boundaries },
    settings: {
      'boundaries/root-path': repoRoot,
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
      // Dependency direction: apps may use shared packages, packages may never
      // import an app, and apps may not import each other (they communicate
      // over HTTP, not source imports). Unlisted combinations are rejected by
      // `default: 'disallow'`; external npm packages are out of scope
      // (`checkAllOrigins` defaults off).
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            {
              from: { element: { type: 'app' } },
              allow: { to: { element: { type: ['contracts', 'tooling'] } } },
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
