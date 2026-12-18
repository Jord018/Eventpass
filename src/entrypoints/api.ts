import { loadEnv } from '../config/env.ts';
import { createLogger } from '../shared/logging/logger.ts';

// Phase 1: validates config and logs. The HTTP server is added in Phase 3 (createApp).
try {
  const env = loadEnv();
  createLogger(env.LOG_LEVEL).info({ nodeEnv: env.NODE_ENV }, 'configuration loaded');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
