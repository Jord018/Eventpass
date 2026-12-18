import { sql } from 'drizzle-orm';
import { bigint, check, index, integer, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, tstz, updatedAt } from '../../../shared/db/columns.ts';
import { users } from '../../auth/persistence/schema.ts';
import { events } from '../../event/persistence/schema.ts';
import { ticketTypes } from '../../ticket/persistence/schema.ts';

export const reservations = pgTable(
  'reservations',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),
    status: text('status').notNull().default('PENDING'),
    expiresAt: tstz('expires_at').notNull(),
    confirmedAt: tstz('confirmed_at'),
    expiredAt: tstz('expired_at'),
    cancelledAt: tstz('cancelled_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Composite FK target for orders(reservation_id, user_id).
    unique('reservations_id_user_uq').on(t.id, t.userId),
    index('reservations_user_created_idx').on(t.userId, t.createdAt.desc(), t.id.desc()),
    index('reservations_pending_expiry_idx').on(t.expiresAt, t.id).where(sql`${t.status} = 'PENDING'`),
    index('reservations_event_id_idx').on(t.eventId),
    check('reservations_status_ck', sql`${t.status} IN ('PENDING', 'CONFIRMED', 'EXPIRED', 'CANCELLED')`),
    check('reservations_confirmed_at_ck', sql`(${t.status} = 'CONFIRMED') = (${t.confirmedAt} IS NOT NULL)`),
    check('reservations_expired_at_ck', sql`(${t.status} = 'EXPIRED') = (${t.expiredAt} IS NOT NULL)`),
    check('reservations_cancelled_at_ck', sql`(${t.status} = 'CANCELLED') = (${t.cancelledAt} IS NOT NULL)`),
  ],
);

export const reservationItems = pgTable(
  'reservation_items',
  {
    id: id(),
    reservationId: uuid('reservation_id')
      .notNull()
      .references(() => reservations.id),
    ticketTypeId: uuid('ticket_type_id')
      .notNull()
      .references(() => ticketTypes.id),
    quantity: integer('quantity').notNull(),
    unitPriceAmount: bigint('unit_price_amount', { mode: 'number' }).notNull(),
  },
  (t) => [
    // Composite FK target for inventory_allocations(reservation_item_id, ticket_type_id).
    unique('reservation_items_id_type_uq').on(t.id, t.ticketTypeId),
    unique('reservation_items_reservation_type_uq').on(t.reservationId, t.ticketTypeId),
    index('reservation_items_ticket_type_idx').on(t.ticketTypeId),
    check('reservation_items_quantity_ck', sql`${t.quantity} > 0`),
    check('reservation_items_unit_price_ck', sql`${t.unitPriceAmount} > 0`),
  ],
);
