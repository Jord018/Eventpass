import { describe, expect, it } from 'vitest';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitedError,
  ServiceUnavailableError,
  UnauthenticatedError,
  ValidationError,
} from '../../../src/shared/errors/app-error.ts';

describe('AppError hierarchy', () => {
  it.each([
    [new ValidationError([{ path: 'email' }]), 'VALIDATION_FAILED', 400],
    [new UnauthenticatedError(), 'UNAUTHENTICATED', 401],
    [new ForbiddenError(), 'FORBIDDEN', 403],
    [new NotFoundError(), 'NOT_FOUND', 404],
    [new ConflictError('INSUFFICIENT_INVENTORY', 'Not enough tickets'), 'INSUFFICIENT_INVENTORY', 409],
    [new ConflictError('IDEMPOTENCY_KEY_REUSED', 'Key reused'), 'IDEMPOTENCY_KEY_REUSED', 422],
    [new RateLimitedError(30), 'RATE_LIMITED', 429],
    [new ServiceUnavailableError(), 'SERVICE_UNAVAILABLE', 503],
  ])('%o maps to its code and status', (error, code, status) => {
    expect(error).toBeInstanceOf(AppError);
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe(code);
    expect(error.status).toBe(status);
    expect(error.name).toBe(error.constructor.name);
  });

  it('keeps details and retry-after', () => {
    expect(new ValidationError(['x']).details).toEqual(['x']);
    expect(new RateLimitedError(30).retryAfterSeconds).toBe(30);
  });
});
