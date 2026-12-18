import { index, pgTable, uuid } from 'drizzle-orm/pg-core';
import { id, tstz } from '../../../shared/db/columns.ts';
import { users } from '../../auth/persistence/schema.ts';
import { tickets } from '../../ticket/persistence/schema.ts';

export const checkIns = pgTable(
  'check_ins',
  {
    id: id(),
    // One successful check-in per ticket; duplicates are decided by ON CONFLICT (ticket_id).
    ticketId: uuid('ticket_id')
      .notNull()
      .unique('check_ins_ticket_id_uq')
      .references(() => tickets.id),
    checkedInBy: uuid('checked_in_by')
      .notNull()
      .references(() => users.id),
    checkedInAt: tstz('checked_in_at').notNull().defaultNow(),
  },
  (t) => [index('check_ins_checked_in_by_idx').on(t.checkedInBy)],
);
