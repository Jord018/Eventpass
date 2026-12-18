import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { TestProject } from 'vitest/node';
import { runMigrations } from '../../src/db/migrate.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

// One PostgreSQL container per `db` run (APPROVED: shared database, files run sequentially),
// migrated through the same code path as production (blueprint 3.12).
export default async function setup(project: TestProject) {
  const container = await new PostgreSqlContainer('postgres:18.7').start();
  const url = container.getConnectionUri();
  await runMigrations(url);

  project.provide('databaseUrl', url);
  return async () => {
    await container.stop();
  };
}
