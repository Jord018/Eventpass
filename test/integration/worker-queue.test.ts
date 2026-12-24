import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { withTransaction } from '../../src/shared/db/tx.ts';
import { claim, complete, fail, processBatch, type WorkTable } from '../../src/shared/worker/queue.ts';
import { outboxEvents } from '../../src/shared/worker/schema.ts';
import { FixedClock } from '../support/clock.ts';
import { databaseUrl } from '../support/db.ts';

// K-16: claim with SKIP LOCKED and finish in the same transaction. No lease: a crash is a rollback.
const outbox: WorkTable = {
  name: 'outbox_events',
  statusColumn: 'status',
  readyStatuses: ['PENDING', 'RETRYING'],
  doneStatus: 'PUBLISHED',
  doneAtColumn: 'published_at',
};

describe('worker queue (outbox_events)', () => {
  const db = drizzle(databaseUrl());
  let clock: FixedClock;
  const now = () => clock.now();

  const seed = async (rows: Partial<typeof outboxEvents.$inferInsert>[]) => {
    const inserted = await db
      .insert(outboxEvents)
      .values(
        rows.map((r) => ({
          aggregateType: 'order',
          aggregateId: '00000000-0000-7000-8000-000000000001',
          eventType: 'order.paid',
          payload: {},
          maxAttempts: 10,
          nextRetryAt: now(),
          ...r,
        })),
      )
      .returning({ id: outboxEvents.id });
    return inserted.map((r) => r.id);
  };

  const row = async (id: string) => (await db.select().from(outboxEvents).where(eq(outboxEvents.id, id)))[0]!;

  beforeEach(async () => {
    clock = new FixedClock();
    await db.$client.query('TRUNCATE outbox_events');
  });

  afterAll(async () => {
    await db.$client.end();
  });

  describe('claim', () => {
    it('returns due rows and counts the attempt', async () => {
      const [id] = await seed([{}]);
      const claimed = await withTransaction(db, (tx) => claim(tx, outbox, { now: now(), limit: 10 }));
      expect(claimed).toEqual([{ id, attempts: 1 }]);
    });

    it('skips rows that are not due yet', async () => {
      await seed([{ nextRetryAt: new Date(now().getTime() + 1) }]);
      expect(await withTransaction(db, (tx) => claim(tx, outbox, { now: now(), limit: 10 }))).toEqual([]);
    });

    it('skips rows in a finished status', async () => {
      await seed([{ status: 'PUBLISHED' }, { status: 'FAILED' }]);
      expect(await withTransaction(db, (tx) => claim(tx, outbox, { now: now(), limit: 10 }))).toEqual([]);
    });

    it('takes retrying rows as well as pending ones', async () => {
      const ids = await seed([{ status: 'RETRYING', attempts: 2 }]);
      const claimed = await withTransaction(db, (tx) => claim(tx, outbox, { now: now(), limit: 10 }));
      expect(claimed).toEqual([{ id: ids[0], attempts: 3 }]);
    });

    it('honours the batch limit and takes the oldest due rows first', async () => {
      const base = now().getTime();
      const [late, early, mid] = await seed([
        { nextRetryAt: new Date(base - 1_000) },
        { nextRetryAt: new Date(base - 3_000) },
        { nextRetryAt: new Date(base - 2_000) },
      ]);
      const claimed = await withTransaction(db, (tx) => claim(tx, outbox, { now: now(), limit: 2 }));
      expect(claimed.map((c) => c.id).sort()).toEqual([early!, mid!].sort());
      expect((await row(late!)).attempts).toBe(0);
    });

    it('rolls the attempt count back when the transaction fails (a crash is not an attempt)', async () => {
      const [id] = await seed([{}]);
      await expect(
        withTransaction(db, async (tx) => {
          await claim(tx, outbox, { now: now(), limit: 10 });
          throw new Error('worker died');
        }),
      ).rejects.toThrow('worker died');
      expect((await row(id!)).attempts).toBe(0);
      expect((await row(id!)).status).toBe('PENDING');
    });

    it('never hands the same row to two concurrent workers', async () => {
      const ids = await seed([{}, {}, {}, {}]);
      let release!: () => void;
      const hold = new Promise<void>((resolve) => (release = resolve));
      let firstClaimed!: () => void;
      const firstHasRows = new Promise<void>((resolve) => (firstClaimed = resolve));

      const first = withTransaction(db, async (tx) => {
        const got = await claim(tx, outbox, { now: now(), limit: 2 });
        firstClaimed();
        await hold; // keeps its row locks, like a worker mid-job
        return got;
      });
      await firstHasRows;
      const second = await withTransaction(db, (tx) => claim(tx, outbox, { now: now(), limit: 10 }));
      release();
      const firstRows = await first;

      expect(firstRows).toHaveLength(2);
      expect(second).toHaveLength(2);
      const all = [...firstRows, ...second].map((c) => c.id);
      expect(new Set(all).size).toBe(4);
      expect(all.sort()).toEqual([...ids].sort());
    });
  });

  describe('complete', () => {
    it('sets the done status and stamps the done time', async () => {
      const [id] = await seed([{}]);
      await withTransaction(db, async (tx) => {
        await claim(tx, outbox, { now: now(), limit: 1 });
        await complete(tx, outbox, id!, now());
      });
      const r = await row(id!);
      expect(r.status).toBe('PUBLISHED');
      expect(r.publishedAt).toEqual(now());
      expect(r.attempts).toBe(1);
    });
  });

  describe('fail', () => {
    const retryDelayMs = 30_000;

    it('schedules a retry after the fixed delay while attempts remain', async () => {
      const [id] = await seed([{}]);
      await withTransaction(db, async (tx) => {
        const [c] = await claim(tx, outbox, { now: now(), limit: 1 });
        await fail(tx, outbox, { id: id!, attempts: c!.attempts, maxAttempts: 10, now: now(), retryDelayMs, error: 'boom' });
      });
      const r = await row(id!);
      expect(r.status).toBe('RETRYING');
      expect(r.nextRetryAt).toEqual(new Date(now().getTime() + retryDelayMs));
      expect(r.lastError).toBe('boom');
    });

    it('uses the same delay on every retry (no backoff, no jitter)', async () => {
      const [id] = await seed([{ status: 'RETRYING', attempts: 6 }]);
      await withTransaction(db, async (tx) => {
        const [c] = await claim(tx, outbox, { now: now(), limit: 1 });
        await fail(tx, outbox, { id: id!, attempts: c!.attempts, maxAttempts: 10, now: now(), retryDelayMs, error: 'x' });
      });
      expect((await row(id!)).nextRetryAt).toEqual(new Date(now().getTime() + retryDelayMs));
    });

    it('becomes FAILED on the last allowed attempt and is never claimed again', async () => {
      const [id] = await seed([{ status: 'RETRYING', attempts: 9 }]);
      await withTransaction(db, async (tx) => {
        const [c] = await claim(tx, outbox, { now: now(), limit: 1 });
        expect(c!.attempts).toBe(10);
        await fail(tx, outbox, { id: id!, attempts: c!.attempts, maxAttempts: 10, now: now(), retryDelayMs, error: 'gave up' });
      });
      const r = await row(id!);
      expect(r.status).toBe('FAILED');
      expect(r.lastError).toBe('gave up');
      clock.advance(10 * retryDelayMs);
      expect(await withTransaction(db, (tx) => claim(tx, outbox, { now: now(), limit: 10 }))).toEqual([]);
    });
  });
});

describe('processBatch (outbox_events)', () => {
  const db = drizzle(databaseUrl());
  let clock: FixedClock;
  const config = () => ({ clock, batchSize: 20, maxAttempts: 3, retryDelayMs: 30_000 });

  const seed = async (count: number, extra: Partial<typeof outboxEvents.$inferInsert> = {}) =>
    (
      await db
        .insert(outboxEvents)
        .values(
          Array.from({ length: count }, () => ({
            aggregateType: 'order',
            aggregateId: '00000000-0000-7000-8000-000000000001',
            eventType: 'order.paid',
            payload: { v: 0 },
            maxAttempts: 10,
            nextRetryAt: clock.now(),
            ...extra,
          })),
        )
        .returning({ id: outboxEvents.id })
    ).map((r) => r.id);

  const row = async (id: string) => (await db.select().from(outboxEvents).where(eq(outboxEvents.id, id)))[0]!;

  beforeEach(async () => {
    clock = new FixedClock();
    await db.$client.query('TRUNCATE outbox_events');
  });

  afterAll(async () => {
    await db.$client.end();
  });

  it('runs the handler for each claimed row and completes them', async () => {
    const ids = await seed(3);
    const seen: string[] = [];
    const n = await processBatch(db, outbox, async (_tx, c) => void seen.push(c.id), config());
    expect(n).toBe(3);
    expect(seen.sort()).toEqual([...ids].sort());
    for (const id of ids) expect((await row(id)).status).toBe('PUBLISHED');
  });

  it('returns 0 and calls nothing when no row is due', async () => {
    const handler = vi.fn();
    expect(await processBatch(db, outbox, handler, config())).toBe(0);
    expect(handler).not.toHaveBeenCalled();
  });

  it('rolls back what a failing handler wrote, records the failure, and still completes the others', async () => {
    const [bad, good] = await seed(2);
    await processBatch(
      db,
      outbox,
      async (tx, c) => {
        await tx.update(outboxEvents).set({ payload: { v: 1 } }).where(eq(outboxEvents.id, c.id));
        if (c.id === bad) throw new Error('handler blew up');
      },
      config(),
    );
    const failed = await row(bad!);
    expect(failed.status).toBe('RETRYING');
    expect(failed.payload).toEqual({ v: 0 }); // the handler's write was rolled back
    expect(failed.lastError).toBe('handler blew up');
    expect(failed.nextRetryAt).toEqual(new Date(clock.now().getTime() + 30_000));
    expect(failed.attempts).toBe(1);
    const ok = await row(good!);
    expect(ok.status).toBe('PUBLISHED');
    expect(ok.payload).toEqual({ v: 1 });
  });

  it('retries after the delay and ends as FAILED after maxAttempts', async () => {
    const [id] = await seed(1);
    const alwaysFails = async () => {
      throw new Error('nope');
    };
    for (let attempt = 1; attempt <= 3; attempt++) {
      expect(await processBatch(db, outbox, alwaysFails, config())).toBe(1);
      expect((await row(id!)).attempts).toBe(attempt);
      expect(await processBatch(db, outbox, alwaysFails, config())).toBe(0); // not due until the delay has passed
      clock.advance(30_000);
    }
    expect((await row(id!)).status).toBe('FAILED');
    expect(await processBatch(db, outbox, alwaysFails, config())).toBe(0);
  });

  it('keeps a non-Error throw readable in last_error', async () => {
    const [id] = await seed(1);
    await processBatch(db, outbox, async () => Promise.reject('plain string'), config());
    expect((await row(id!)).lastError).toBe('plain string');
  });
});
