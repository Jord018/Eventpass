import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { buildTestApp, capturingLogger } from '../support/app.ts';
import { databaseUrl } from '../support/db.ts';

describe('health endpoints with a database', () => {
  const built = buildTestApp({ databaseUrl: databaseUrl() });

  afterAll(async () => {
    await built.close();
  });

  it('GET /health/ready answers 200 when PostgreSQL is reachable', async () => {
    const res = await request(built.app).get('/health/ready');
    expect(res.status).toBe(200);
  });
});

describe('health endpoints when PostgreSQL drops a connection', () => {
  it('survives a terminated idle connection and keeps answering ready', async () => {
    const { logger, lines } = capturingLogger();
    const built = buildTestApp({ databaseUrl: databaseUrl(), logger });
    const admin = new pg.Client({ connectionString: databaseUrl() });
    try {
      await admin.connect();
      const { rows } = await built.db.$client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      const dropped = new Promise((resolve) => built.db.$client.once('error', resolve));
      await admin.query('SELECT pg_terminate_backend($1)', [rows[0]?.pid]);
      await dropped; // the pool saw the drop; before the fix this was an uncaught exception

      const res = await request(built.app).get('/health/ready');
      expect(res.status).toBe(200);
      expect(lines.join('')).toContain('idle database client error');
    } finally {
      await admin.end();
      await built.close();
    }
  });
});
