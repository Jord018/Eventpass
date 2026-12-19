import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import type { Logger } from 'pino';
import type { Db } from './tx.ts';

/**
 * The one place that builds the pool. pg emits 'error' when PostgreSQL drops an idle connection
 * (restart, failover); without a listener Node treats it as uncaught and the process dies.
 * The pool discards that client and reconnects on the next query.
 */
export function createDb(connectionString: string, max: number, logger: Logger): Db & { $client: Pool } {
  const db = drizzle({ connection: { connectionString, max } });
  db.$client.on('error', (err) => logger.error({ err }, 'idle database client error'));
  return db;
}
