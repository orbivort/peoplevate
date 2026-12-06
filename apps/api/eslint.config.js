import globals from 'globals';
import tseslint from 'typescript-eslint';
import baseConfig from '@peoplevate/eslint-config';

export default tseslint.config(
  ...baseConfig,
  {
    files: ['**/*.ts'],
    languageOptions: {
      globals: globals.node,
      // Type-aware rules need a program. `tsconfig.eslint.json` is a
      // lint-only superset of the build, test and tooling configs, so every
      // linted file (src, tests, Prisma config/seed) belongs to a project.
      parserOptions: {
        project: ['./tsconfig.eslint.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  { ignores: ['generated'] },
);
