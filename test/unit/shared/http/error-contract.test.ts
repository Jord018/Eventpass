import { Router } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitedError,
  ServiceUnavailableError,
  UnauthenticatedError,
  ValidationError,
} from '../../../../src/shared/errors/app-error.ts';
import { buildTestApp, capturingLogger } from '../../../support/app.ts';

// Phase 3 acceptance (blueprint 4.4): documented codes for every error class; unknown errors leak no stack.

const thrown = Router();
thrown.get('/validation', () => {
  throw new ValidationError([{ path: ['email'], message: 'Invalid email' }]);
});
thrown.get('/unauthenticated', () => {
  throw new UnauthenticatedError();
});
thrown.get('/forbidden', () => {
  throw new ForbiddenError();
});
thrown.get('/not-found', () => {
  throw new NotFoundError('Event not found');
});
thrown.get('/conflict', () => {
  throw new ConflictError('INSUFFICIENT_INVENTORY', 'Not enough tickets', { ticketTypeIds: ['t1'] });
});
thrown.get('/reused', () => {
  throw new ConflictError('IDEMPOTENCY_KEY_REUSED', 'Key reused with a different body');
});
thrown.get('/rate-limited', () => {
  throw new RateLimitedError(42);
});
thrown.get('/unavailable', () => {
  throw new ServiceUnavailableError();
});
thrown.get('/zod', () => {
  z.object({ email: z.email() }).parse({ email: 'not-an-email' });
});
thrown.get('/async', async () => {
  await Promise.resolve();
  throw new NotFoundError();
});
thrown.get('/unknown', () => {
  throw new Error('secret connection string postgres://admin:hunter2@db');
});
thrown.get('/unexpected-unique', () => {
  // A pg unique violation where no code expects one is a bug, not a conflict (blueprint 4.4).
  throw Object.assign(new Error('duplicate key value violates unique constraint "users_email_lower_uq"'), {
    code: '23505',
  });
});
thrown.post('/echo', (req, res) => {
  res.json(req.body);
});

describe('error contract', () => {
  let close: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await close?.();
  });

  function app(logger = capturingLogger().logger) {
    const built = buildTestApp({ routers: [thrown], logger });
    close = built.close;
    return built.app;
  }

  it.each([
    ['/validation', 400, 'VALIDATION_FAILED'],
    ['/unauthenticated', 401, 'UNAUTHENTICATED'],
    ['/forbidden', 403, 'FORBIDDEN'],
    ['/not-found', 404, 'NOT_FOUND'],
    ['/conflict', 409, 'INSUFFICIENT_INVENTORY'],
    ['/reused', 422, 'IDEMPOTENCY_KEY_REUSED'],
    ['/rate-limited', 429, 'RATE_LIMITED'],
    ['/unavailable', 503, 'SERVICE_UNAVAILABLE'],
    ['/async', 404, 'NOT_FOUND'],
  ])('GET %s returns %i %s in the documented shape', async (path, status, code) => {
    const res = await request(app()).get(path);
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({
      error: expect.objectContaining({ code, message: expect.any(String), requestId: expect.any(String) }),
    });
  });

  it('keeps details for validation and conflict errors', async () => {
    const a = app();
    expect((await request(a).get('/validation')).body.error.details).toEqual([
      { path: ['email'], message: 'Invalid email' },
    ]);
    expect((await request(a).get('/conflict')).body.error.details).toEqual({ ticketTypeIds: ['t1'] });
  });

  it('sets Retry-After on 429', async () => {
    const res = await request(app()).get('/rate-limited');
    expect(res.headers['retry-after']).toBe('42');
  });

  it('turns a raw ZodError into 400 VALIDATION_FAILED with its issues', async () => {
    const res = await request(app()).get('/zod');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.details).toEqual([expect.objectContaining({ path: ['email'] })]);
  });

  it('answers malformed JSON with 400 VALIDATION_FAILED, not 500', async () => {
    const res = await request(app()).post('/echo').set('content-type', 'application/json').send('{"broken":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('answers an unknown route with 404 NOT_FOUND', async () => {
    const res = await request(app()).get('/no/such/route');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('hides unknown errors from the client but logs them with the stack', async () => {
    const { logger, lines } = capturingLogger();
    const res = await request(app(logger)).get('/unknown');

    expect(res.status).toBe(500);
    expect(res.body.error).toEqual({
      code: 'INTERNAL_ERROR',
      message: expect.any(String),
      requestId: expect.any(String),
    });
    expect(res.text).not.toContain('hunter2');
    expect(res.text).not.toMatch(/at .+\.ts:\d+/); // no stack frames

    const logged = lines.join('\n');
    expect(logged).toContain(res.body.error.requestId);
    expect(logged).toMatch(/at .+:\d+/); // stack kept for operators
  });

  it('maps an unexpected database unique violation to 500, not 409', async () => {
    const res = await request(app()).get('/unexpected-unique');
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(res.text).not.toContain('users_email_lower_uq');
  });

  it('returns the same request id in the header and the error body, unique per request', async () => {
    const a = app();
    const first = await request(a).get('/not-found');
    const second = await request(a).get('/not-found');
    expect(first.headers['x-request-id']).toBe(first.body.error.requestId);
    expect(first.body.error.requestId).not.toBe(second.body.error.requestId);
  });
});
