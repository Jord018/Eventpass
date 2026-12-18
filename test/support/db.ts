import pg from 'pg';
import { inject } from 'vitest';

export function databaseUrl(): string {
  return inject('databaseUrl');
}

/** Opens N genuinely separate connections (APPROVED rule for concurrency tests). Caller closes them. */
export async function openClients(count: number): Promise<pg.Client[]> {
  return Promise.all(
    Array.from({ length: count }, async () => {
      const client = new pg.Client({ connectionString: databaseUrl() });
      await client.connect();
      return client;
    }),
  );
}

export async function closeClients(clients: pg.Client[]): Promise<void> {
  await Promise.all(clients.map((client) => client.end()));
}

/** Empties every table in `public` so each test starts from a known state. Migration history lives in schema `drizzle`. */
export async function resetDatabase(client: pg.Client): Promise<void> {
  const { rows } = await client.query<{ name: string }>(
    `SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public'`,
  );
  if (rows.length > 0) {
    await client.query(`TRUNCATE ${rows.map((r) => r.name).join(', ')} RESTART IDENTITY CASCADE`);
  }
}
