import { loadEnv } from '../config/env.ts';
import { createDb } from '../shared/db/create-db.ts';
import { systemClock } from '../shared/clock/clock.ts';
import { createApp } from '../shared/http/create-app.ts';
import { createLogger } from '../shared/logging/logger.ts';

try {
  const env = loadEnv();
  const logger = createLogger(env.LOG_LEVEL);
  const db = createDb(env.DATABASE_URL, env.DB_POOL_MAX, logger);
  // Module routers join here from Phase 4 on.
  const app = createApp({ db, clock: systemClock, logger, routers: [] });
  app.listen(env.PORT, () => logger.info({ port: env.PORT, nodeEnv: env.NODE_ENV }, 'api listening'));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
