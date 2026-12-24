import { sql } from 'drizzle-orm';
import type { Clock } from '../clock/clock.ts';
import { withTransaction, type Db, type Tx } from '../db/tx.ts';

/**
 * K-16: a worker claims rows with FOR UPDATE SKIP LOCKED and finishes them in the same transaction.
 * There is no lease. If the worker dies the transaction rolls back, PostgreSQL drops the row locks,
 * and the next worker claims the same rows (attempts included: a crash does not count as an attempt).
 * Table and column names come from constants in the owning module, never from input.
 */
export interface WorkTable {
  name: string;
  statusColumn: string;
  /** Statuses a worker may pick up (PENDING and RETRYING, plus UNKNOWN for refunds). */
  readyStatuses: readonly string[];
  doneStatus: string;
  /** Column stamped when the row completes (published_at, processed_at, succeeded_at). */
  doneAtColumn?: string;
}

export type Claimed = { id: string; attempts: number };

const ident = sql.identifier;

/** Locks up to `limit` due rows, oldest first, skipping rows another worker holds, and counts the attempt. */
export async function claim(tx: Tx, table: WorkTable, { now, limit }: { now: Date; limit: number }): Promise<Claimed[]> {
  const statuses = sql.join(
    table.readyStatuses.map((s) => sql`${s}`),
    sql`, `,
  );
  const { rows } = await tx.execute<Claimed>(sql`
    WITH due AS (
      SELECT id FROM ${ident(table.name)}
      WHERE ${ident(table.statusColumn)} IN (${statuses}) AND next_retry_at <= ${now}
      ORDER BY next_retry_at, id
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE ${ident(table.name)} AS t SET attempts = t.attempts + 1
    FROM due WHERE t.id = due.id
    RETURNING t.id, t.attempts`);
  return rows;
}

export async function complete(tx: Tx, table: WorkTable, id: string, now: Date): Promise<void> {
  const doneAt = table.doneAtColumn ? sql`, ${ident(table.doneAtColumn)} = ${now}` : sql``;
  await tx.execute(
    sql`UPDATE ${ident(table.name)} SET ${ident(table.statusColumn)} = ${table.doneStatus}${doneAt} WHERE id = ${id}`,
  );
}

/** Fixed retry delay, no backoff and no jitter. The attempt that reaches `maxAttempts` is final. */
export async function fail(
  tx: Tx,
  table: WorkTable,
  f: { id: string; attempts: number; maxAttempts: number; now: Date; retryDelayMs: number; error: string },
): Promise<void> {
  const final = f.attempts >= f.maxAttempts;
  const nextRetryAt = new Date(f.now.getTime() + f.retryDelayMs);
  await tx.execute(sql`
    UPDATE ${ident(table.name)}
    SET ${ident(table.statusColumn)} = ${final ? 'FAILED' : 'RETRYING'},
        next_retry_at = ${final ? sql`next_retry_at` : nextRetryAt},
        last_error = ${f.error}
    WHERE id = ${f.id}`);
}

export type Handler = (tx: Tx, row: Claimed) => Promise<void>;

/**
 * One batch in one transaction: claim, then run the handler for each row inside a savepoint.
 * A handler that throws loses only its own writes; the row is recorded as failed and the rest of the
 * batch carries on. If the process dies the whole transaction rolls back and the rows are claimed again.
 * Returns how many rows were claimed.
 */
export function processBatch(
  db: Db,
  table: WorkTable,
  handler: Handler,
  { clock, batchSize, maxAttempts, retryDelayMs }: { clock: Clock; batchSize: number; maxAttempts: number; retryDelayMs: number },
): Promise<number> {
  return withTransaction(db, async (tx) => {
    const rows = await claim(tx, table, { now: clock.now(), limit: batchSize });
    for (const row of rows) {
      try {
        await tx.transaction((sp) => handler(sp, row));
        await complete(tx, table, row.id, clock.now());
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        await fail(tx, table, { id: row.id, attempts: row.attempts, maxAttempts, now: clock.now(), retryDelayMs, error });
      }
    }
    return rows.length;
  });
}
