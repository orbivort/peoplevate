import globals from 'globals';
import baseConfig from '@peoplevate/eslint-config';

// This package runs under Node (it reads `process.env.CI`), so it needs Node
// globals on top of the shared base.
export default [
  ...baseConfig,
  {
    files: ['**/*.js'],
    languageOptions: {
      globals: globals.node,
    },
  },
];
