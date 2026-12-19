import type { Router } from 'express';
import type { Logger } from 'pino';
import { createDb } from '../../src/shared/db/create-db.ts';
import { createApp } from '../../src/shared/http/create-app.ts';
import { createLogger } from '../../src/shared/logging/logger.ts';
import { FixedClock } from './clock.ts';

// Nothing listens on port 1, so a query fails fast with ECONNREFUSED; pg connects lazily, so building the app never fails.
export const UNREACHABLE_DATABASE_URL = 'postgres://nobody:nothing@127.0.0.1:1/none';

/** Builds the real app through createApp, the same factory the API entrypoint uses, without opening a port. */
export function buildTestApp(options: {
  databaseUrl?: string;
  routers?: Router[];
  clock?: FixedClock;
  logger?: Logger;
} = {}) {
  const clock = options.clock ?? new FixedClock();
  const logger = options.logger ?? createLogger('silent');
  const db = createDb(options.databaseUrl ?? UNREACHABLE_DATABASE_URL, 10, logger);
  const app = createApp({ db, clock, logger, routers: options.routers ?? [] });
  return { app, db, clock, logger, close: () => db.$client.end() };
}

/** Logger whose lines can be inspected, to prove what reaches the logs. */
export function capturingLogger(): { logger: Logger; lines: string[] } {
  const lines: string[] = [];
  return { logger: createLogger('error', { write: (line: string) => void lines.push(line) }), lines };
}
