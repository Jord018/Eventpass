import { is, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../../src/db/migrate.ts';
import * as schema from '../../src/db/schema.ts';
import { databaseUrl } from '../support/db.ts';

const isTable = (value: unknown): value is PgTable => is(value, PgTable);

// The TypeScript schema, not only the SQL, must match the real tables: typed writes and reads go through it.
describe('Drizzle schema against the migrated database', () => {
  const db = drizzle(databaseUrl(), { schema });

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE users, refresh_sessions RESTART IDENTITY CASCADE`);
  });

  afterAll(async () => {
    await db.$client.end();
  });

  it('runMigrations is a no-op on an up-to-date database', async () => {
    const count = async () =>
      Number((await db.execute<{ n: string }>(sql`SELECT count(*) AS n FROM drizzle.__drizzle_migrations`)).rows[0]!.n);
    const before = await count();
    await runMigrations(databaseUrl());
    expect(await count()).toBe(before);
  });

  it('round-trips typed rows, with uuidv7 ids, defaults and bytea as Buffer', async () => {
    const [user] = await db
      .insert(schema.users)
      .values({ email: 'fan@example.com', passwordHash: 'x', displayName: 'Fan' })
      .returning();
    expect(user!.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/); // version nibble 7
    expect(user!.role).toBe('CUSTOMER');
    expect(user!.accountStatus).toBe('ACTIVE');
    expect(user!.createdAt).toBeInstanceOf(Date);

    const tokenHash = Buffer.from('a1b2c3', 'hex');
    await db.insert(schema.refreshSessions).values({
      userId: user!.id,
      tokenHash,
      expiresAt: new Date('2027-01-15T00:00:00Z'),
    });
    const [session] = await db.select().from(schema.refreshSessions);
    expect(Buffer.isBuffer(session!.tokenHash)).toBe(true);
    expect(session!.tokenHash.equals(tokenHash)).toBe(true);
  });

  // Catches a constraint added to the SQL by hand but not to TypeScript, or the reverse.
  it.each(Object.values(schema).filter(isTable).map((t) => [getTableConfig(t).name, t] as const))(
    '%s declares exactly the constraints and indexes the database has',
    async (name, table) => {
      const config = getTableConfig(table);
      const declared = [
        ...config.checks.map((c) => c.name),
        ...config.uniqueConstraints.map((u) => u.getName()),
        ...config.columns.filter((c) => c.isUnique).map((c) => c.uniqueName!),
        ...config.foreignKeys.map((fk) => fk.getName()),
        ...config.indexes.map((i) => i.config.name!),
      ].sort();

      const { rows } = await db.execute<{ name: string }>(sql`
        SELECT conname AS name FROM pg_constraint
        WHERE conrelid = ${name}::regclass AND contype IN ('c', 'u', 'f')
        UNION
        SELECT indexname FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = ${name}
          AND indexname NOT IN (SELECT conname FROM pg_constraint WHERE conrelid = ${name}::regclass)`);
      expect(declared).toEqual(rows.map((r) => r.name).sort());
    },
  );

  it('maps bigint money columns to numbers', async () => {
    const [organizer] = await db
      .insert(schema.users)
      .values({ email: 'org@example.com', passwordHash: 'x', displayName: 'Org', role: 'ORGANIZER' })
      .returning();
    const [event] = await db
      .insert(schema.events)
      .values({
        organizerId: organizer!.id,
        title: 'Show',
        venue: 'Hall',
        startAt: new Date('2027-01-01T18:00:00Z'),
        endAt: new Date('2027-01-01T21:00:00Z'),
      })
      .returning();
    const [type] = await db
      .insert(schema.ticketTypes)
      .values({ eventId: event!.id, name: 'GA', priceAmount: 150_000, currency: 'THB', totalQuantity: 10 })
      .returning();
    expect(type!.priceAmount).toBe(150_000);
    expect(type!.reservedQuantity).toBe(0);
  });
});
