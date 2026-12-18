import { loadEnv } from '../config/env.ts';
import { runMigrations } from '../db/migrate.ts';
import { createLogger } from '../shared/logging/logger.ts';

// Runs as its own step before API and Worker start (APPROVED); exits non-zero on any failure.
try {
  const env = loadEnv();
  const logger = createLogger(env.LOG_LEVEL);
  await runMigrations(env.DATABASE_URL);
  logger.info('migrations applied');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
