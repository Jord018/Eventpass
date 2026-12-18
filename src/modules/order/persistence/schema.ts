import { sql } from 'drizzle-orm';
import { bigint, char, check, foreignKey, index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, tstz, updatedAt } from '../../../shared/db/columns.ts';
import { users } from '../../auth/persistence/schema.ts';
import { reservations } from '../../reservation/persistence/schema.ts';

export const orders = pgTable(
  'orders',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    reservationId: uuid('reservation_id').notNull().unique('orders_reservation_id_uq'),
    status: text('status').notNull().default('PENDING_PAYMENT'),
    totalAmount: bigint('total_amount', { mode: 'number' }).notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    paidAt: tstz('paid_at'),
    ticketsIssuedAt: tstz('tickets_issued_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // The order's reservation must belong to the same user (APPROVED).
    foreignKey({
      name: 'orders_reservation_user_fk',
      columns: [t.reservationId, t.userId],
      foreignColumns: [reservations.id, reservations.userId],
    }),
    index('orders_user_created_idx').on(t.userId, t.createdAt.desc(), t.id.desc()),
    check(
      'orders_status_ck',
      sql`${t.status} IN ('PENDING_PAYMENT', 'PAID', 'EXPIRED', 'CANCELLED', 'REFUND_PENDING', 'REFUNDED')`,
    ),
    check('orders_total_ck', sql`${t.totalAmount} >= 0`),
  ],
);
