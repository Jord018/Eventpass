import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { bytea, createdAt, id, tstz, updatedAt } from '../../../shared/db/columns.ts';

export const users = pgTable(
  'users',
  {
    id: id(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    displayName: text('display_name').notNull(),
    role: text('role').notNull().default('CUSTOMER'),
    accountStatus: text('account_status').notNull().default('ACTIVE'),
    disabledAt: tstz('disabled_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('users_email_lower_uq').on(sql`lower(${t.email})`),
    check('users_email_len_ck', sql`char_length(${t.email}) <= 254`),
    check('users_display_name_len_ck', sql`char_length(${t.displayName}) BETWEEN 1 AND 100`),
    check('users_role_ck', sql`${t.role} IN ('CUSTOMER', 'ORGANIZER', 'ADMIN')`),
    check('users_account_status_ck', sql`${t.accountStatus} IN ('ACTIVE', 'DISABLED')`),
    check('users_disabled_at_ck', sql`(${t.accountStatus} = 'DISABLED') = (${t.disabledAt} IS NOT NULL)`),
  ],
);

export const refreshSessions = pgTable(
  'refresh_sessions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    tokenHash: bytea('token_hash').notNull().unique('refresh_sessions_token_hash_uq'),
    expiresAt: tstz('expires_at').notNull(),
    revokedAt: tstz('revoked_at'),
    createdAt: createdAt(),
    lastUsedAt: tstz('last_used_at').notNull().defaultNow(),
  },
  (t) => [index('refresh_sessions_user_id_idx').on(t.userId)],
);
