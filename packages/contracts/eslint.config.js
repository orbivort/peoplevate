import globals from 'globals';
import tseslint from 'typescript-eslint';
import baseConfig from '@peoplevate/eslint-config';

export default tseslint.config(...baseConfig, {
  files: ['**/*.ts'],
  languageOptions: {
    globals: globals.node,
    // `tsconfig.json` includes `src/**/*.ts`, tests included.
    parserOptions: {
      project: ['./tsconfig.json'],
      tsconfigRootDir: import.meta.dirname,
    },
  },
});
