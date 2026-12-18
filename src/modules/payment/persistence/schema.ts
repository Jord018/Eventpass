import { sql } from 'drizzle-orm';
import { bigint, char, check, index, jsonb, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { bytea, createdAt, id, leaseColumns, tstz, updatedAt } from '../../../shared/db/columns.ts';
import { orders } from '../../order/persistence/schema.ts';

export const payments = pgTable(
  'payments',
  {
    id: id(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    provider: text('provider').notNull(),
    providerPaymentId: text('provider_payment_id'),
    idempotencyKey: text('idempotency_key').notNull().unique('payments_idempotency_key_uq'),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    status: text('status').notNull().default('CREATED'),
    failureCode: text('failure_code'),
    succeededAt: tstz('succeeded_at'),
    failedAt: tstz('failed_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('payments_provider_payment_uq').on(t.provider, t.providerPaymentId),
    index('payments_order_created_idx').on(t.orderId, t.createdAt),
    check('payments_amount_ck', sql`${t.amount} > 0`),
    check('payments_status_ck', sql`${t.status} IN ('CREATED', 'PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED')`),
  ],
);

export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: id(),
    provider: text('provider').notNull(),
    providerEventId: text('provider_event_id').notNull(),
    eventType: text('event_type').notNull(),
    rawBody: bytea('raw_body').notNull(),
    parsedPayload: jsonb('parsed_payload').notNull(),
    signature: text('signature').notNull(),
    paymentId: uuid('payment_id').references(() => payments.id),
    processingStatus: text('processing_status').notNull().default('PENDING'),
    ...leaseColumns(),
    receivedAt: tstz('received_at').notNull().defaultNow(),
    processedAt: tstz('processed_at'),
  },
  (t) => [
    unique('webhook_events_provider_event_uq').on(t.provider, t.providerEventId),
    index('webhook_events_ready_idx')
      .on(t.nextRetryAt, t.id)
      .where(sql`${t.processingStatus} IN ('PENDING', 'RETRYING')`),
    index('webhook_events_lease_idx').on(t.lockedUntil, t.id).where(sql`${t.processingStatus} = 'PROCESSING'`),
    index('webhook_events_payment_id_idx').on(t.paymentId).where(sql`${t.paymentId} IS NOT NULL`),
    check(
      'webhook_events_status_ck',
      sql`${t.processingStatus} IN ('PENDING', 'PROCESSING', 'RETRYING', 'PROCESSED', 'IGNORED', 'DEAD')`,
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
    currency: char('currency', { length: 3 }).notNull(),
    reason: text('reason').notNull(),
    idempotencyKey: text('idempotency_key').notNull().unique('refunds_idempotency_key_uq'),
    providerRefundId: text('provider_refund_id'),
    status: text('status').notNull().default('PENDING'),
    ...leaseColumns(),
    succeededAt: tstz('succeeded_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('refunds_ready_idx')
      .on(t.nextRetryAt, t.id)
      .where(sql`${t.status} IN ('PENDING', 'RETRYING', 'UNKNOWN')`),
    index('refunds_lease_idx').on(t.lockedUntil, t.id).where(sql`${t.status} = 'PROCESSING'`),
    check('refunds_amount_ck', sql`${t.amount} > 0`),
    check('refunds_reason_ck', sql`${t.reason} IN ('LATE_PAYMENT_NO_INVENTORY', 'DUPLICATE_PAYMENT')`),
    check(
      'refunds_status_ck',
      sql`${t.status} IN ('PENDING', 'PROCESSING', 'UNKNOWN', 'RETRYING', 'SUCCEEDED', 'FAILED', 'DEAD')`,
    ),
    check('refunds_attempts_ck', sql`${t.attempts} >= 0`),
  ],
);
