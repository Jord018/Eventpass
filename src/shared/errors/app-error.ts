/** Blueprint 4.4: typed errors carry a stable code, an HTTP status and a client-safe message. */
export class AppError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: unknown;

  constructor(code: string, status: number, message: string, details?: unknown) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(details: unknown) {
    super('VALIDATION_FAILED', 400, 'Request validation failed', details);
  }
}

export class UnauthenticatedError extends AppError {
  constructor(message = 'Authentication required') {
    super('UNAUTHENTICATED', 401, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Not allowed') {
    super('FORBIDDEN', 403, message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found') {
    super('NOT_FOUND', 404, message);
  }
}

export type ConflictCode =
  | 'INSUFFICIENT_INVENTORY'
  | 'RESERVATION_EXPIRED'
  | 'ALREADY_CHECKED_IN'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'IDEMPOTENCY_KEY_IN_PROGRESS';

export class ConflictError extends AppError {
  constructor(code: ConflictCode, message: string, details?: unknown) {
    // Blueprint 4.4 maps a reused idempotency key to 422, other conflicts to 409.
    super(code, code === 'IDEMPOTENCY_KEY_REUSED' ? 422 : 409, message, details);
  }
}

export class RateLimitedError extends AppError {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super('RATE_LIMITED', 429, 'Too many requests');
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = 'Service temporarily unavailable') {
    super('SERVICE_UNAVAILABLE', 503, message);
  }
}
