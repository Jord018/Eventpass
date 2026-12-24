import { sql } from 'drizzle-orm';
import { bigint, char, check, index, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { bytea, createdAt, id, retryColumns, tstz, updatedAt } from '../../../shared/db/columns.ts';
import { orders } from '../../order/persistence/schema.ts';

export const payments = pgTable(
  'payments',
  {
    id: id(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    providerPaymentId: text('provider_payment_id'),
    idempotencyKey: text('idempotency_key').notNull().unique('payments_idempotency_key_uq'),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    status: text('status').notNull().default('PENDING'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('payments_provider_payment_uq').on(t.providerPaymentId),
    index('payments_order_created_idx').on(t.orderId, t.createdAt),
    check('payments_amount_ck', sql`${t.amount} > 0`),
    check('payments_status_ck', sql`${t.status} IN ('PENDING', 'SUCCEEDED', 'FAILED')`),
  ],
);

export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: id(),
    providerEventId: text('provider_event_id').notNull(),
    eventType: text('event_type').notNull(),
    rawBody: bytea('raw_body').notNull(),
    processingStatus: text('processing_status').notNull().default('PENDING'),
    ...retryColumns(),
    receivedAt: tstz('received_at').notNull().defaultNow(),
    processedAt: tstz('processed_at'),
  },
  (t) => [
    unique('webhook_events_provider_event_uq').on(t.providerEventId),
    index('webhook_events_ready_idx')
      .on(t.nextRetryAt, t.id)
      .where(sql`${t.processingStatus} IN ('PENDING', 'RETRYING')`),
    check(
      'webhook_events_status_ck',
      sql`${t.processingStatus} IN ('PENDING', 'RETRYING', 'PROCESSED', 'FAILED')`,
    ),
    check('webhook_events_attempts_ck', sql`${t.attempts} >= 0`),
  ],
);

export const refunds = pgTable(
  'refunds',
  {
    id: id(),
    paymentId: uuid('payment_id')
      .notNull()
      .unique('refunds_payment_id_uq')
      .references(() => payments.id),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    reason: text('reason').notNull(),
    idempotencyKey: text('idempotency_key').notNull().unique('refunds_idempotency_key_uq'),
    providerRefundId: text('provider_refund_id'),
    status: text('status').notNull().default('PENDING'),
    ...retryColumns(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('refunds_ready_idx')
      .on(t.nextRetryAt, t.id)
      .where(sql`${t.status} IN ('PENDING', 'RETRYING', 'UNKNOWN')`),
    check('refunds_amount_ck', sql`${t.amount} > 0`),
    check('refunds_reason_ck', sql`${t.reason} IN ('LATE_PAYMENT_NO_INVENTORY', 'DUPLICATE_PAYMENT')`),
    check(
      'refunds_status_ck',
      sql`${t.status} IN ('PENDING', 'UNKNOWN', 'RETRYING', 'SUCCEEDED', 'FAILED')`,
    ),
    check('refunds_attempts_ck', sql`${t.attempts} >= 0`),
  ],
);
