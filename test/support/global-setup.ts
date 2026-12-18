import { existsSync } from 'node:fs';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

const MIGRATIONS = 'drizzle';

// One PostgreSQL container per `db` run (APPROVED: shared database, files run sequentially).
export default async function setup(project: TestProject) {
  const container = await new PostgreSqlContainer('postgres:18.7').start();
  const url = container.getConnectionUri();

  // shortcut: skips when no migration exists yet; the guard can go once Phase 2 commits the first one.
  if (existsSync(`${MIGRATIONS}/meta/_journal.json`)) {
    const db = drizzle(url);
    await migrate(db, { migrationsFolder: MIGRATIONS });
    await db.$client.end();
  }

  project.provide('databaseUrl', url);
  return async () => {
    await container.stop();
  };
}
