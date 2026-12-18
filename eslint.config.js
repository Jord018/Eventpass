import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Feature modules. Keep in sync with src/modules/*.
export const MODULES = ['auth', 'event', 'ticket', 'reservation', 'order', 'payment', 'checkin'];

// A relative import that climbs into a module folder may only target that module's index.ts.
const moduleInternals = `^(?:\\.\\./)+(?:modules/)?(?:${MODULES.join('|')})/(?!index\\.ts$)`;

export default defineConfig(
  { ignores: ['coverage/', 'node_modules/', 'drizzle/'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: { globals: globals.node },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: moduleInternals,
              message: "Import another module only through its index.ts.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/shared/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '(?:^|/)modules/',
              message: 'Shared infrastructure must not import feature modules.',
            },
          ],
        },
      ],
    },
  },
);
