import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, tstz, updatedAt } from '../../../shared/db/columns.ts';
import { users } from '../../auth/persistence/schema.ts';

export const events = pgTable(
  'events',
  {
    id: id(),
    organizerId: uuid('organizer_id')
      .notNull()
      .references(() => users.id),
    title: text('title').notNull(),
    description: text('description'),
    venue: text('venue').notNull(),
    startAt: tstz('start_at').notNull(),
    endAt: tstz('end_at').notNull(),
    status: text('status').notNull().default('DRAFT'),
    publishedAt: tstz('published_at'),
    cancelledAt: tstz('cancelled_at'),
    archivedAt: tstz('archived_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('events_organizer_created_idx').on(t.organizerId, t.createdAt.desc(), t.id.desc()),
    index('events_published_start_idx').on(t.startAt, t.id).where(sql`${t.status} = 'PUBLISHED'`),
    check('events_title_len_ck', sql`char_length(${t.title}) BETWEEN 1 AND 200`),
    check('events_description_len_ck', sql`char_length(${t.description}) <= 10000`),
    check('events_time_range_ck', sql`${t.endAt} > ${t.startAt}`),
    check('events_status_ck', sql`${t.status} IN ('DRAFT', 'PUBLISHED', 'CANCELLED')`),
    check('events_cancelled_at_ck', sql`(${t.status} = 'CANCELLED') = (${t.cancelledAt} IS NOT NULL)`),
  ],
);
