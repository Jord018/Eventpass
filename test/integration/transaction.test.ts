import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { withTransaction } from '../../src/shared/db/tx.ts';
import { databaseUrl } from '../support/db.ts';

// Blueprint 2.4: one place that opens a Read Committed transaction, commits on success, rolls back on error.
describe('withTransaction', () => {
  const db = drizzle(databaseUrl());

  const count = async () => Number((await db.execute<{ n: string }>(sql`SELECT count(*) AS n FROM tx_probe`)).rows[0]!.n);

  beforeAll(async () => {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS tx_probe (id int PRIMARY KEY)`);
  });

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE tx_probe`);
  });

  afterAll(async () => {
    await db.execute(sql`DROP TABLE IF EXISTS tx_probe`);
    await db.$client.end();
  });

  it('commits and returns the callback result', async () => {
    const result = await withTransaction(db, async (tx) => {
      await tx.execute(sql`INSERT INTO tx_probe VALUES (1)`);
      return 'done';
    });
    expect(result).toBe('done');
    expect(await count()).toBe(1);
  });

  it('rolls back every write and rethrows the original error', async () => {
    const boom = new Error('fail after the first write');
    await expect(
      withTransaction(db, async (tx) => {
        await tx.execute(sql`INSERT INTO tx_probe VALUES (1)`);
        throw boom;
      }),
    ).rejects.toBe(boom);
    expect(await count()).toBe(0);
  });

  it('runs at READ COMMITTED (APPROVED isolation level)', async () => {
    const level = await withTransaction(db, async (tx) => {
      const { rows } = await tx.execute<{ level: string }>(sql`SELECT current_setting('transaction_isolation') AS level`);
      return rows[0]!.level;
    });
    expect(level).toBe('read committed');
  });

  it('hides its writes from other connections until commit', async () => {
    const outside = drizzle(databaseUrl());
    try {
      await withTransaction(db, async (tx) => {
        await tx.execute(sql`INSERT INTO tx_probe VALUES (1)`);
        const seen = await outside.execute<{ n: string }>(sql`SELECT count(*) AS n FROM tx_probe`);
        expect(Number(seen.rows[0]!.n)).toBe(0);
      });
      expect(await count()).toBe(1);
    } finally {
      await outside.$client.end();
    }
  });
});
