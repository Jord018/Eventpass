import { sql } from 'drizzle-orm';
import { customType, integer, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// Drizzle 0.45 has no built-in bytea column.
export const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

/** uuid PK with PostgreSQL 18's built-in uuidv7() (blueprint 3.1). */
export const id = () => uuid('id').primaryKey().default(sql`uuidv7()`);

export const tstz = (name: string) => timestamp(name, { withTimezone: true });

export const createdAt = () => tstz('created_at').notNull().defaultNow();

/** Default for the insert only; later writes set it from the application Clock (blueprint 3.1). */
export const updatedAt = () => tstz('updated_at').notNull().defaultNow();

/** Retry bookkeeping shared by the worker tables. No lease: a worker holds a row lock for one transaction (K-16). */
export const retryColumns = () => ({
  attempts: integer('attempts').notNull().default(0),
  nextRetryAt: tstz('next_retry_at').notNull().defaultNow(),
  lastError: text('last_error'),
});
