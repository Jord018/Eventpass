import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { backendPid, waitUntilBlocked } from '../support/barrier.ts';
import { closeClients, openClients } from '../support/db.ts';

// Proves the concurrency toolkit: separate connections really contend, and the barrier sees the wait.
describe('lock-wait barrier', () => {
  let clients: pg.Client[];

  beforeAll(async () => {
    clients = await openClients(3);
    await clients[0]!.query('CREATE TABLE IF NOT EXISTS barrier_probe (id int PRIMARY KEY, n int NOT NULL)');
    await clients[0]!.query('INSERT INTO barrier_probe VALUES (1, 0) ON CONFLICT DO NOTHING');
  });

  afterAll(async () => {
    await clients[0]!.query('DROP TABLE IF EXISTS barrier_probe');
    await closeClients(clients);
  });

  it('second writer blocks on the row lock until the first commits', async () => {
    const [a, b, observer] = clients as [pg.Client, pg.Client, pg.Client];
    const order: string[] = [];
    // Read the pid before B blocks: a pg client runs one query at a time, so asking later would queue behind the UPDATE.
    const bPid = await backendPid(b);

    await a.query('BEGIN');
    await a.query('SELECT n FROM barrier_probe WHERE id = 1 FOR UPDATE');

    await b.query('BEGIN');
    const bDone = b
      .query('UPDATE barrier_probe SET n = n + 1 WHERE id = 1')
      .then(() => order.push('b updated'));

    await waitUntilBlocked(observer, bPid);
    order.push('b blocked');

    await a.query('UPDATE barrier_probe SET n = n + 10 WHERE id = 1');
    await a.query('COMMIT');
    await bDone;
    await b.query('COMMIT');

    const { rows } = await observer.query<{ n: number }>('SELECT n FROM barrier_probe WHERE id = 1');
    expect(order).toEqual(['b blocked', 'b updated']);
    expect(rows[0]!.n).toBe(11);
  });

  it('times out when the backend never blocks', async () => {
    const [, b, observer] = clients as [pg.Client, pg.Client, pg.Client];
    await expect(waitUntilBlocked(observer, await backendPid(b), 50)).rejects.toThrow('did not block');
  });
});
