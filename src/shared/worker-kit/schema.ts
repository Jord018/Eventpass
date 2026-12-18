import { sql } from 'drizzle-orm';
import { bytea, createdAt, id, leaseColumns, tstz } from '../db/columns.ts';
import { check, index, integer, jsonb, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { users } from '../../modules/auth/persistence/schema.ts';

// Shared infrastructure owns these because several modules write them (OD-18, recorded in ADR 0003).

export const outboxEvents = pgTable(
  'outbox_events',
  {
    id: id(),
    aggregateType: text('aggregate_type').notNull(),
    aggregateId: uuid('aggregate_id').notNull(),
    eventType: text('event_type').notNull(),
    payload: jsonb('payload').notNull(),
    status: text('status').notNull().default('PENDING'),
    ...leaseColumns(),
    maxAttempts: integer('max_attempts').notNull(),
    lockedBy: text('locked_by'),
    createdAt: createdAt(),
    publishedAt: tstz('published_at'),
  },
  (t) => [
    index('outbox_events_ready_idx').on(t.nextRetryAt, t.id).where(sql`${t.status} IN ('PENDING', 'RETRYING')`),
    index('outbox_events_lease_idx').on(t.lockedUntil, t.id).where(sql`${t.status} = 'PROCESSING'`),
    check('outbox_events_status_ck', sql`${t.status} IN ('PENDING', 'PROCESSING', 'RETRYING', 'PUBLISHED', 'DEAD')`),
    check('outbox_events_attempts_ck', sql`${t.attempts} >= 0`),
    check('outbox_events_max_attempts_ck', sql`${t.maxAttempts} > 0`),
    check(
      'outbox_events_lease_ck',
      sql`(${t.status} = 'PROCESSING') = (${t.leaseToken} IS NOT NULL AND ${t.lockedUntil} IS NOT NULL)`,
    ),
  ],
);

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    scope: text('scope').notNull(),
    key: text('key').notNull(),
    requestHash: bytea('request_hash').notNull(),
    status: text('status').notNull().default('IN_PROGRESS'),
    responseStatus: integer('response_status'),
    responseBody: jsonb('response_body'),
    lockedUntil: tstz('locked_until'),
    createdAt: createdAt(),
    expiresAt: tstz('expires_at').notNull(),
  },
  (t) => [
    unique('idempotency_keys_user_scope_key_uq').on(t.userId, t.scope, t.key),
    check('idempotency_keys_key_len_ck', sql`char_length(${t.key}) BETWEEN 1 AND 255`),
    check('idempotency_keys_status_ck', sql`${t.status} IN ('IN_PROGRESS', 'COMPLETED')`),
  ],
);
