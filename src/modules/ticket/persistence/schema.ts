import { sql } from 'drizzle-orm';
import { bigint, char, check, foreignKey, index, integer, pgTable, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { bytea, createdAt, id, tstz, updatedAt } from '../../../shared/db/columns.ts';
import { events } from '../../event/persistence/schema.ts';
import { orders } from '../../order/persistence/schema.ts';
import { reservationItems } from '../../reservation/persistence/schema.ts';

export const ticketTypes = pgTable(
  'ticket_types',
  {
    id: id(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),
    name: text('name').notNull(),
    priceAmount: bigint('price_amount', { mode: 'number' }).notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    totalQuantity: integer('total_quantity').notNull(),
    reservedQuantity: integer('reserved_quantity').notNull().default(0),
    soldQuantity: integer('sold_quantity').notNull().default(0),
    status: text('status').notNull().default('ACTIVE'),
    archivedAt: tstz('archived_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('ticket_types_event_name_uq').on(t.eventId, t.name),
    check('ticket_types_name_len_ck', sql`char_length(${t.name}) BETWEEN 1 AND 100`),
    check('ticket_types_price_ck', sql`${t.priceAmount} > 0`),
    check('ticket_types_total_ck', sql`${t.totalQuantity} > 0`),
    check('ticket_types_reserved_ck', sql`${t.reservedQuantity} >= 0`),
    check('ticket_types_sold_ck', sql`${t.soldQuantity} >= 0`),
    // The APPROVED no-oversell invariant, enforced even if application code is wrong.
    check('ticket_types_capacity_ck', sql`${t.reservedQuantity} + ${t.soldQuantity} <= ${t.totalQuantity}`),
    check('ticket_types_status_ck', sql`${t.status} IN ('ACTIVE', 'INACTIVE')`),
  ],
);

export const inventoryAllocations = pgTable(
  'inventory_allocations',
  {
    id: id(),
    reservationItemId: uuid('reservation_item_id').notNull(),
    ticketTypeId: uuid('ticket_type_id')
      .notNull()
      .references(() => ticketTypes.id),
    quantity: integer('quantity').notNull(),
    status: text('status').notNull().default('ACTIVE'),
    createdAt: createdAt(),
    releasedAt: tstz('released_at'),
    consumedAt: tstz('consumed_at'),
  },
  (t) => [
    foreignKey({
      name: 'inventory_allocations_item_type_fk',
      columns: [t.reservationItemId, t.ticketTypeId],
      foreignColumns: [reservationItems.id, reservationItems.ticketTypeId],
    }),
    uniqueIndex('inventory_allocations_one_active_uq').on(t.reservationItemId).where(sql`${t.status} = 'ACTIVE'`),
    index('inventory_allocations_item_type_idx').on(t.reservationItemId, t.ticketTypeId),
    index('inventory_allocations_ticket_type_idx').on(t.ticketTypeId),
    check('inventory_allocations_quantity_ck', sql`${t.quantity} > 0`),
    check('inventory_allocations_status_ck', sql`${t.status} IN ('ACTIVE', 'RELEASED', 'CONSUMED')`),
    check(
      'inventory_allocations_status_times_ck',
      sql`(${t.status} = 'ACTIVE' AND ${t.releasedAt} IS NULL AND ${t.consumedAt} IS NULL)
        OR (${t.status} = 'RELEASED' AND ${t.releasedAt} IS NOT NULL AND ${t.consumedAt} IS NULL)
        OR (${t.status} = 'CONSUMED' AND ${t.consumedAt} IS NOT NULL AND ${t.releasedAt} IS NULL)`,
    ),
  ],
);

export const tickets = pgTable(
  'tickets',
  {
    id: id(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    ticketTypeId: uuid('ticket_type_id')
      .notNull()
      .references(() => ticketTypes.id),
    ticketSequence: integer('ticket_sequence').notNull(),
    qrTokenHash: bytea('qr_token_hash').notNull().unique('tickets_qr_token_hash_uq'),
    status: text('status').notNull().default('VALID'),
    issuedAt: tstz('issued_at').notNull().defaultNow(),
    voidedAt: tstz('voided_at'),
  },
  (t) => [
    unique('tickets_order_type_sequence_uq').on(t.orderId, t.ticketTypeId, t.ticketSequence),
    index('tickets_ticket_type_idx').on(t.ticketTypeId),
    check('tickets_sequence_ck', sql`${t.ticketSequence} >= 1`),
    check('tickets_status_ck', sql`${t.status} IN ('VALID', 'VOIDED')`),
    check('tickets_voided_at_ck', sql`(${t.status} = 'VOIDED') = (${t.voidedAt} IS NOT NULL)`),
  ],
);
