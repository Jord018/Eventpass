import { drizzle } from 'drizzle-orm/node-postgres';
import { loadEnv } from '../config/env.ts';
import { systemClock } from '../shared/clock/clock.ts';
import { purgeExpiredIdempotencyKeys } from '../shared/http/idempotency.ts';
import { createApp } from '../shared/http/create-app.ts';
import { createLogger } from '../shared/logging/logger.ts';

try {
  const env = loadEnv();
  const logger = createLogger(env.LOG_LEVEL);
  const db = drizzle({ connection: { connectionString: env.DATABASE_URL, max: env.DB_POOL_MAX } });
  // Module routers join here from Phase 4 on.
  const app = createApp({ db, clock: systemClock, logger, routers: [] });
  // Expired idempotency keys are only replaced when the same key returns, so sweep them hourly (ADR 0004).
  const purge = () =>
    purgeExpiredIdempotencyKeys({ db, clock: systemClock }).catch((error: unknown) =>
      logger.error({ err: error }, 'idempotency purge failed'),
    );
  setInterval(() => void purge(), 60 * 60 * 1000).unref();
  app.listen(env.PORT, () => logger.info({ port: env.PORT, nodeEnv: env.NODE_ENV }, 'api listening'));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
