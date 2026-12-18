import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { buildTestApp } from '../support/app.ts';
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
