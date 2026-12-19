import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

export type Db = NodePgDatabase<Record<string, unknown>>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Blueprint 2.4: the one place that opens a transaction; commits on success, rolls back and rethrows on error. */
export function withTransaction<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(fn, { isolationLevel: 'read committed' });
}
