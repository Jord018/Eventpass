import { Router, type RequestHandler } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { RATE_LIMITS, rateLimiter } from '../../../../src/shared/http/rate-limit.ts';
import { buildTestApp } from '../../../support/app.ts';

// Phase 3 acceptance (blueprint 5.4, K-03): over the limit -> 429 with Retry-After, in-memory store.

// Stands in for the Phase 5 auth middleware: the limiter keys "user" routes by res.locals.userId.
const asUser: RequestHandler = (req, res, next) => {
  res.locals.userId = req.header('x-test-user');
  next();
};

describe('rate limiter', () => {
  let close: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await close?.();
  });

  function appWith(router: Router) {
    const built = buildTestApp({ routers: [router] });
    close = built.close;
    return built.app;
  }

  it('matches the limits in blueprint 5.4', () => {
    expect(RATE_LIMITS).toEqual({
      auth: { limit: 10, windowMs: 60_000, keyBy: 'ip' },
      reservation: { limit: 10, windowMs: 60_000, keyBy: 'user' },
    });
  });

  it('returns 429 RATE_LIMITED with Retry-After once an IP passes the limit', async () => {
    const router = Router();
    router.post('/auth/login', rateLimiter({ limit: 3, windowMs: 60_000, keyBy: 'ip' }), (_req, res) => {
      res.status(204).end();
    });
    const app = appWith(router);

    for (let i = 0; i < 3; i++) {
      expect((await request(app).post('/auth/login')).status).toBe(204);
    }
    const blocked = await request(app).post('/auth/login');

    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toEqual(
      expect.objectContaining({ code: 'RATE_LIMITED', requestId: expect.any(String) }),
    );
    const retryAfter = Number(blocked.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(60);
  });

  it('counts each user separately on user-keyed routes', async () => {
    const router = Router();
    router.post('/reservations', asUser, rateLimiter({ limit: 2, windowMs: 60_000, keyBy: 'user' }), (_req, res) => {
      res.status(201).end();
    });
    const app = appWith(router);
    const as = (user: string) => request(app).post('/reservations').set('x-test-user', user);

    expect((await as('alice')).status).toBe(201);
    expect((await as('alice')).status).toBe(201);
    expect((await as('alice')).status).toBe(429);
    expect((await as('bob')).status).toBe(201);
  });

  it('leaves routes without a limiter unlimited', async () => {
    const router = Router();
    router.post('/auth/login', rateLimiter({ limit: 1, windowMs: 60_000, keyBy: 'ip' }), (_req, res) => {
      res.status(204).end();
    });
    router.get('/events', (_req, res) => {
      res.status(200).json([]);
    });
    const app = appWith(router);

    await request(app).post('/auth/login');
    expect((await request(app).post('/auth/login')).status).toBe(429);
    for (let i = 0; i < 5; i++) {
      expect((await request(app).get('/events')).status).toBe(200);
    }
  });
});
