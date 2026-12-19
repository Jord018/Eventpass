import { Router, type RequestHandler } from 'express';
import type pg from 'pg';
import request from 'supertest';
import { vi, afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ConflictError } from '../../src/shared/errors/app-error.ts';
import { idempotency, purgeExpiredIdempotencyKeys } from '../../src/shared/http/idempotency.ts';
import { buildTestApp, capturingLogger } from '../support/app.ts';
import { FixedClock } from '../support/clock.ts';
import { closeClients, databaseUrl, openClients, resetDatabase } from '../support/db.ts';

// Phase 3 acceptance + blueprint 6.4: replay, mismatch (422), in-progress (409), crashed in-progress recovery.
// Rules from 3.5 and OD-17: key unique per (user, scope, key); 24 h replay window; 4xx business outcomes are
// stored and replayed, 5xx are not.

const HOUR = 60 * 60 * 1000;

// Stands in for the Phase 5 auth middleware.
const asUser: RequestHandler = (req, res, next) => {
  res.locals.userId = req.header('x-test-user');
  next();
};

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

describe('idempotency-key middleware', () => {
  let client: pg.Client;
  let alice: string;
  let bob: string;
  let calls: number;
  let behaviour: 'ok' | 'conflict' | 'crash-once' | 'gate' | 'no-content';
  let entered: ReturnType<typeof deferred>;
  let release: ReturnType<typeof deferred>;
  let built: ReturnType<typeof buildTestApp>;
  let clock: FixedClock;

  beforeAll(async () => {
    [client] = (await openClients(1)) as [pg.Client];
  });

  afterAll(async () => {
    await closeClients([client]);
  });

  beforeEach(async () => {
    await resetDatabase(client);
    const insert = `INSERT INTO users (email, password_hash, display_name) VALUES ($1, 'x', 'Test') RETURNING id`;
    alice = (await client.query<{ id: string }>(insert, ['alice@example.com'])).rows[0]!.id;
    bob = (await client.query<{ id: string }>(insert, ['bob@example.com'])).rows[0]!.id;

    calls = 0;
    behaviour = 'ok';
    entered = deferred();
    release = deferred();
    clock = new FixedClock('2027-01-01T00:00:00.000Z');

    const router = Router();
    built = buildTestApp({ databaseUrl: databaseUrl(), clock, routers: [router] });
    const handler: RequestHandler = async (req, res) => {
      calls++;
      if (behaviour === 'conflict') throw new ConflictError('INSUFFICIENT_INVENTORY', 'Sold out');
      if (behaviour === 'crash-once' && calls === 1) throw new Error('database blew up');
      if (behaviour === 'gate' && calls === 1) {
        entered.resolve();
        await release.promise;
      }
      if (behaviour === 'no-content') {
        res.status(204).end();
        return;
      }
      res.status(201).json({ call: calls, received: req.body });
    };
    const guard = (heartbeatMs: number) => idempotency({ db: built.db, clock, logger: built.logger, heartbeatMs });
    router.post('/orders', asUser, guard(60_000), handler);
    router.post('/slow-orders', asUser, guard(20), handler); // heartbeat fast enough to observe
  });

  afterEach(async () => {
    release.resolve(); // never leave a gated request hanging
    await built.close();
  });

  const post = (user: string, key: string | undefined, body: object) => {
    const req = request(built.app).post('/orders').set('x-test-user', user);
    return (key === undefined ? req : req.set('Idempotency-Key', key)).send(body);
  };

  const keyRow = async (user: string, key: string) =>
    (
      await client.query<{ status: string; response_status: number | null }>(
        `SELECT status, response_status FROM idempotency_keys WHERE user_id = $1 AND key = $2`,
        [user, key],
      )
    ).rows;

  it('rejects a request without Idempotency-Key and never runs the handler', async () => {
    const res = await post(alice, undefined, { qty: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(calls).toBe(0);
  });

  it('rejects a key longer than 255 characters', async () => {
    const res = await post(alice, 'k'.repeat(256), { qty: 1 });
    expect(res.status).toBe(400);
    expect(calls).toBe(0);
  });

  it('replays the stored response for the same key and body, running the handler once', async () => {
    const first = await post(alice, 'key-1', { qty: 2 });
    const second = await post(alice, 'key-1', { qty: 2 });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body).toEqual(first.body);
    expect(calls).toBe(1);
    expect(await keyRow(alice, 'key-1')).toEqual([{ status: 'COMPLETED', response_status: 201 }]);
  });

  it('treats the same JSON with different key order as the same body', async () => {
    await post(alice, 'key-1', { a: 1, b: 2 });
    const replay = await post(alice, 'key-1', { b: 2, a: 1 });
    expect(replay.status).toBe(201);
    expect(calls).toBe(1);
  });

  it('answers 422 IDEMPOTENCY_KEY_REUSED for the same key with a different body', async () => {
    await post(alice, 'key-1', { qty: 2 });
    const res = await post(alice, 'key-1', { qty: 3 });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(calls).toBe(1);
  });

  it('answers 409 while the first request with that key is still running', async () => {
    behaviour = 'gate';
    const first = post(alice, 'key-1', { qty: 2 }).then((res) => res);
    await entered.promise;

    const second = await post(alice, 'key-1', { qty: 2 });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('IDEMPOTENCY_KEY_IN_PROGRESS');

    release.resolve();
    expect((await first).status).toBe(201);
    expect(calls).toBe(1);
  });

  it('lets a retry take over a key whose request crashed mid-flight once its lock has expired', async () => {
    behaviour = 'gate';
    const crashed = post(alice, 'key-1', { qty: 2 }).then((res) => res);
    await entered.promise; // key is IN_PROGRESS; pretend this process died here

    clock.advance(HOUR); // far past any request lock, well inside the 24 h replay window
    const retry = await post(alice, 'key-1', { qty: 2 });
    expect(retry.status).toBe(201);
    expect(calls).toBe(2);

    release.resolve();
    await crashed;
  });

  it('keeps the lock alive while a slow handler is still running, so a retry gets 409 instead of a duplicate run', async () => {
    behaviour = 'gate';
    const slow = request(built.app)
      .post('/slow-orders')
      .set('x-test-user', alice)
      .set('Idempotency-Key', 'key-1')
      .send({ qty: 2 })
      .then((res) => res);
    await entered.promise;

    clock.advance(HOUR); // the original lock is long expired, but the owner is alive and extends it
    await vi.waitFor(async () => {
      const [row] = (await client.query<{ locked_until: Date }>(`SELECT locked_until FROM idempotency_keys`)).rows;
      expect(row!.locked_until.getTime()).toBe(clock.now().getTime() + 30_000);
    });
    const retry = await request(built.app)
      .post('/slow-orders')
      .set('x-test-user', alice)
      .set('Idempotency-Key', 'key-1')
      .send({ qty: 2 });
    expect(retry.status).toBe(409);
    expect(calls).toBe(1);

    release.resolve();
    expect((await slow).status).toBe(201);
    expect(await keyRow(alice, 'key-1')).toEqual([{ status: 'COMPLETED', response_status: 201 }]);
  });

  it('stores and replays a response that did not go through res.json', async () => {
    behaviour = 'no-content';
    const first = await post(alice, 'key-1', { qty: 2 });
    const second = await post(alice, 'key-1', { qty: 2 });

    expect(first.status).toBe(204);
    expect(second.status).toBe(204);
    expect(calls).toBe(1);
    expect(await keyRow(alice, 'key-1')).toEqual([{ status: 'COMPLETED', response_status: 204 }]);
  });

  it('logs a failed response store instead of swallowing it, and still answers the client', async () => {
    const { logger, lines } = capturingLogger();
    const router = Router();
    const own = buildTestApp({ databaseUrl: databaseUrl(), clock, logger, routers: [router] });
    router.post('/orders', asUser, idempotency({ db: own.db, clock, logger }), async (_req, res) => {
      await client.query(`ALTER TABLE idempotency_keys RENAME TO idempotency_keys_away`); // storing now fails
      res.status(201).json({ ok: true });
    });
    try {
      const res = await request(own.app).post('/orders').set('x-test-user', alice).set('Idempotency-Key', 'key-1').send({});
      expect(res.status).toBe(201);
      expect(lines.filter((l) => l.includes('storing the idempotent response failed'))).toHaveLength(2);
    } finally {
      await client.query(`ALTER TABLE idempotency_keys_away RENAME TO idempotency_keys`);
      await own.close();
    }
  });

  it('purges rows past their replay window and keeps live ones', async () => {
    await post(alice, 'old', { qty: 1 });
    clock.advance(24 * HOUR + 1000);
    await post(alice, 'fresh', { qty: 1 });

    expect(await purgeExpiredIdempotencyKeys({ db: built.db, clock })).toBe(1);
    expect(await keyRow(alice, 'old')).toEqual([]);
    expect(await keyRow(alice, 'fresh')).toHaveLength(1);
  });

  it('stores a 4xx business outcome and replays it', async () => {
    behaviour = 'conflict';
    const first = await post(alice, 'key-1', { qty: 2 });
    const second = await post(alice, 'key-1', { qty: 2 });

    expect(first.status).toBe(409);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('INSUFFICIENT_INVENTORY');
    expect(calls).toBe(1);
  });

  it('does not store a 5xx, so the client can retry with the same key', async () => {
    behaviour = 'crash-once';
    const first = await post(alice, 'key-1', { qty: 2 });
    const retry = await post(alice, 'key-1', { qty: 2 });

    expect(first.status).toBe(500);
    expect(retry.status).toBe(201);
    expect(calls).toBe(2);
  });

  it('keeps keys separate per user', async () => {
    expect((await post(alice, 'shared-key', { qty: 1 })).status).toBe(201);
    expect((await post(bob, 'shared-key', { qty: 5 })).status).toBe(201);
    expect(calls).toBe(2);
  });

  it('treats a key as new once its 24 h replay window has passed', async () => {
    await post(alice, 'key-1', { qty: 2 });
    clock.advance(24 * HOUR + 1000);
    const res = await post(alice, 'key-1', { qty: 3 });
    expect(res.status).toBe(201);
    expect(res.body.received).toEqual({ qty: 3 });
    expect(calls).toBe(2);
  });

  it('still replays just inside the 24 h window', async () => {
    await post(alice, 'key-1', { qty: 2 });
    clock.advance(24 * HOUR - 1000);
    expect((await post(alice, 'key-1', { qty: 3 })).status).toBe(422);
  });
});
