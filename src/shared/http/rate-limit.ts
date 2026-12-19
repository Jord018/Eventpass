import { ipKeyGenerator, rateLimit, type AugmentedRequest } from 'express-rate-limit';
import { RateLimitedError } from '../errors/app-error.ts';

export interface RateLimitRule {
  limit: number;
  windowMs: number;
  keyBy: 'ip' | 'user';
}

/** Blueprint 5.4. */
export const RATE_LIMITS = {
  auth: { limit: 10, windowMs: 60_000, keyBy: 'ip' },
  reservation: { limit: 10, windowMs: 60_000, keyBy: 'user' },
} as const satisfies Record<string, RateLimitRule>;

/**
 * shortcut: in-memory store per process (K-03), counters reset on restart and are not shared across instances;
 * move to a shared store if the API ever runs more than one instance.
 */
export function rateLimiter({ limit, windowMs, keyBy }: RateLimitRule) {
  return rateLimit({
    limit,
    windowMs,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // "user" routes sit behind auth, which sets res.locals.userId (Phase 5); fall back to IP if it is missing.
    ...(keyBy === 'user' && {
      keyGenerator: (req, res) => (res.locals.userId as string | undefined) ?? ipKeyGenerator(req.ip ?? ''),
    }),
    handler: (req, _res, next) => {
      const resetAt = (req as AugmentedRequest).rateLimit?.resetTime?.getTime() ?? Date.now() + windowMs;
      next(new RateLimitedError(Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))));
    },
  });
}
