import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/entrypoints/**'],
      reporter: ['text', 'lcov'],
    },
    projects: [
      {
        test: { name: 'unit', include: ['test/unit/**/*.test.ts'] },
      },
      {
        // Real PostgreSQL via Testcontainers from Phase 2; one shared container, files run sequentially.
        test: {
          name: 'db',
          include: ['test/{integration,api,concurrency}/**/*.test.ts'],
          fileParallelism: false,
        },
      },
    ],
  },
});
