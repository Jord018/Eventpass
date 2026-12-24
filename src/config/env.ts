import { z } from 'zod';

// JWT and payment settings join in the phase that uses them. Worker defaults are K-16 (PROPOSED).
const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  RESERVATION_TTL_SECONDS: z.coerce.number().int().positive().default(600),
  MAX_TICKETS_PER_ORDER: z.coerce.number().int().positive().default(5),
  CURRENCY: z.string().regex(/^[A-Z]{3}$/, 'must be an ISO 4217 code such as THB'),
  WORKER_POLL_INTERVAL_MS: positiveInt(1000),
  WORKER_BATCH_SIZE: positiveInt(20),
  WORKER_MAX_ATTEMPTS: positiveInt(10),
  WORKER_RETRY_DELAY_SECONDS: positiveInt(30),
});

export type Env = z.infer<typeof envSchema>;

/** Parses the environment once at startup; throws before any port opens or job is claimed. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    // prettifyError lists variable names and rules, never the values.
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
