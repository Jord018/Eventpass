import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import express, { type ErrorRequestHandler, type Router } from 'express';
import type { Logger } from 'pino';
import { ZodError } from 'zod';
import type { Clock } from '../clock/clock.ts';
import type { Db } from '../db/tx.ts';
import { AppError, NotFoundError, RateLimitedError, ServiceUnavailableError, ValidationError } from '../errors/app-error.ts';

export interface AppDeps {
  db: Db;
  clock: Clock;
  logger: Logger;
  routers: Router[];
}

function isJsonParseError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.parse.failed';
}

/** Blueprint 4.4: every known error becomes { error: { code, message, details?, requestId } }. */
function toAppError(err: unknown): AppError | undefined {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) return new ValidationError(err.issues);
  if (isJsonParseError(err)) return new ValidationError('Malformed JSON body');
  return undefined;
}

export function createApp({ db, logger, routers }: AppDeps) {
  const app = express();

  app.use((_req, res, next) => {
    const requestId = randomUUID();
    res.locals.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    next();
  });

  app.use(express.json());

  // Blueprint 4.1: live = process up; ready = database reachable (used by the deploy health check).
  app.get('/health/live', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });
  app.get('/health/ready', async (_req, res) => {
    try {
      await db.execute(sql`SELECT 1`);
    } catch {
      throw new ServiceUnavailableError('Database unavailable');
    }
    res.status(200).json({ status: 'ok' });
  });

  for (const router of routers) app.use(router);

  app.use((_req, _res, next) => {
    next(new NotFoundError('Route not found'));
  });

  const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const requestId = res.locals.requestId as string;
    const appError = toAppError(err);

    if (!appError) {
      logger.error({ err, requestId }, 'unhandled error');
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error', requestId } });
      return;
    }

    if (appError instanceof RateLimitedError) res.setHeader('Retry-After', String(appError.retryAfterSeconds));
    res.status(appError.status).json({
      error: { code: appError.code, message: appError.message, details: appError.details, requestId },
    });
  };
  app.use(errorHandler);

  return app;
}
