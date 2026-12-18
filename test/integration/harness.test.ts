import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeClients, openClients, resetDatabase } from '../support/db.ts';

describe('test database harness', () => {
  let client: pg.Client;

  beforeAll(async () => {
    [client] = (await openClients(1)) as [pg.Client];
  });

  afterAll(async () => {
    await client.query('DROP TABLE IF EXISTS harness_probe');
    await closeClients([client]);
  });

  it('runs the approved PostgreSQL 18 at Read Committed', async () => {
    const { rows } = await client.query<{ version: string; isolation: string }>(
      `SELECT current_setting('server_version_num') AS version, current_setting('transaction_isolation') AS isolation`,
    );
    expect(Number(rows[0]!.version)).toBeGreaterThanOrEqual(180000);
    expect(rows[0]!.isolation).toBe('read committed');
  });

  it('resetDatabase empties public tables', async () => {
    await client.query('CREATE TABLE IF NOT EXISTS harness_probe (id int PRIMARY KEY)');
    await client.query('INSERT INTO harness_probe VALUES (1), (2)');
    await resetDatabase(client);
    const { rows } = await client.query<{ n: string }>('SELECT count(*) AS n FROM harness_probe');
    expect(rows[0]!.n).toBe('0');
  });
});
