import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Feature modules. Keep in sync with src/modules/*.
export const MODULES = ['auth', 'event', 'ticket', 'reservation', 'order', 'payment', 'checkin'];

// A relative import that climbs into a module folder may only target that module's index.ts.
const moduleInternals = `^(?:\\.\\./)+(?:modules/)?(?:${MODULES.join('|')})/(?!index\\.ts$)`;
// Schema files may reach another module only at its persistence/schema.ts, for cross-module FKs (blueprint 3.10).
const schemaInternals = `^(?:\\.\\./)+(?:modules/)?(?:${MODULES.join('|')})/(?!persistence/schema\\.ts$)`;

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
  {
    // Last, so it replaces both rules above for schema files, shared ones included (ADR 0003).
    files: ['src/**/schema.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ regex: schemaInternals, message: 'Schema files may import only other persistence/schema.ts files.' }] },
      ],
    },
  },
);
