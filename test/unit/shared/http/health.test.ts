import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { buildTestApp } from '../../../support/app.ts';

// Blueprint 4.1: live = process up, ready = database reachable (the deploy health check uses ready).
// The ready-with-database case is in test/api/health.test.ts.
describe('health endpoints without a database', () => {
  let close: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await close?.();
  });

  function app() {
    const built = buildTestApp();
    close = built.close;
    return built.app;
  }

  it('GET /health/live answers 200 even when the database is down', async () => {
    const res = await request(app()).get('/health/live');
    expect(res.status).toBe(200);
  });

  it('GET /health/ready answers 503 SERVICE_UNAVAILABLE when the database is unreachable', async () => {
    const res = await request(app()).get('/health/ready');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(res.text).not.toContain('ECONNREFUSED');
  });
});
