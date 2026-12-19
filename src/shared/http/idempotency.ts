import { createHash } from 'node:crypto';
import { and, eq, inArray, lte, sql } from 'drizzle-orm';
import type { RequestHandler, Response } from 'express';
import type { Logger } from 'pino';
import type { Clock } from '../clock/clock.ts';
import type { Db } from '../db/tx.ts';
import { ConflictError, ValidationError } from '../errors/app-error.ts';
import { idempotencyKeys } from '../worker-kit/schema.ts';

const REPLAY_WINDOW_MS = 24 * 60 * 60 * 1000; // OD-17
const LOCK_MS = 30_000; // a request still IN_PROGRESS after this is treated as crashed

/** Same JSON with keys in a different order must hash the same. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    // Code-unit order, not localeCompare: the hash must not depend on the server's locale. Keys are unique, never equal.
    const keys = Object.keys(obj).sort((a, b) => (a < b ? -1 : 1));
    return Object.fromEntries(keys.map((k) => [k, canonical(obj[k])]));
  }
  return value;
}

export function hashBody(body: unknown): Buffer {
  return createHash('sha256').update(JSON.stringify(canonical(body ?? null))).digest();
}

/**
 * Blueprint 6.4: runs the handler at most once per (user, scope, key) within 24 h.
 * Responses below 500 are stored and replayed; 5xx releases the key so the client can retry.
 * Must run after auth (res.locals.userId).
 */
export function idempotency({
  db,
  clock,
  logger,
  heartbeatMs = LOCK_MS / 3,
}: {
  db: Db;
  clock: Clock;
  logger: Logger;
  heartbeatMs?: number;
}): RequestHandler {
  return async (req, res, next) => {
    const key = req.header('Idempotency-Key');
    if (!key || key.length > 255) {
      throw new ValidationError([{ path: ['Idempotency-Key'], message: 'Header is required, 1 to 255 characters' }]);
    }
    const userId = res.locals.userId as string;
    const scope = `${req.method} ${req.baseUrl}${(req.route as { path?: string } | undefined)?.path ?? req.path}`;
    const requestHash = hashBody(req.body);
    const now = clock.now();
    const lockedUntil = new Date(now.getTime() + LOCK_MS);

    // Claim atomically: a new key, an expired key, or a crashed IN_PROGRESS key with the same body.
    const t = idempotencyKeys;
    const [claimed] = await db
      .insert(t)
      .values({ userId, scope, key, requestHash, lockedUntil, expiresAt: new Date(now.getTime() + REPLAY_WINDOW_MS) })
      .onConflictDoUpdate({
        target: [t.userId, t.scope, t.key],
        set: {
          requestHash,
          status: 'IN_PROGRESS',
          responseStatus: null,
          responseBody: null,
          lockedUntil,
          expiresAt: new Date(now.getTime() + REPLAY_WINDOW_MS),
        },
        setWhere: sql`${t.expiresAt} <= ${now}
          OR (${t.status} = 'IN_PROGRESS' AND ${t.lockedUntil} <= ${now} AND ${t.requestHash} = ${requestHash})`,
      })
      .returning({ id: t.id });

    if (!claimed) {
      const [row] = await db
        .select()
        .from(t)
        .where(and(eq(t.userId, userId), eq(t.scope, scope), eq(t.key, key)));
      if (!row) throw new Error('idempotency key vanished between claim and read');
      if (!row.requestHash.equals(requestHash)) {
        throw new ConflictError('IDEMPOTENCY_KEY_REUSED', 'Idempotency-Key was already used with a different body');
      }
      if (row.status === 'IN_PROGRESS') {
        throw new ConflictError('IDEMPOTENCY_KEY_IN_PROGRESS', 'A request with this Idempotency-Key is still running');
      }
      // A stored null body means the original response was not JSON (204, redirect, plain text).
      if (row.responseBody === null) res.status(row.responseStatus!).end();
      else res.status(row.responseStatus!).json(row.responseBody);
      return;
    }

    // The row is fenced by (id, IN_PROGRESS, lockedUntil): a request that lost its claim can never overwrite its successor.
    let lock = lockedUntil;
    const owns = (at: Date) => and(eq(t.id, claimed.id), eq(t.status, 'IN_PROGRESS'), eq(t.lockedUntil, at));

    // Heartbeat: while this process is alive and the handler is running, keep extending the lock. Another request can
    // only take the key over when the owner has really died (no heartbeat), never because a handler is merely slow.
    let inflight: Promise<void> = Promise.resolve();
    const heartbeat = setInterval(() => {
      inflight = inflight
        .then(async () => {
          const next = new Date(clock.now().getTime() + LOCK_MS);
          const [row] = await db.update(t).set({ lockedUntil: next }).where(owns(lock)).returning({ id: t.id });
          if (row) lock = next;
          else clearInterval(heartbeat); // claim lost, stop extending
        })
        .catch((error: unknown) => logger.warn({ err: error }, 'idempotency heartbeat failed'));
    }, heartbeatMs);
    heartbeat.unref();

    // Capture a JSON body; every other way of ending the response (send, end, redirect, 204) is caught in end().
    let jsonBody: unknown;
    let hasJsonBody = false;
    const json = res.json.bind(res);
    res.json = (body: unknown) => {
      jsonBody = body;
      hasJsonBody = true;
      return json(body);
    };

    // 4xx and 2xx are stored for replay, 5xx releases the key. Retried once; on failure it is logged, not swallowed.
    const settle = async () => {
      const status = res.statusCode;
      const run = async () => {
        const at = owns(lock);
        const rows =
          status < 500
            ? db
                .update(t)
                .set({ status: 'COMPLETED', responseStatus: status, responseBody: hasJsonBody ? jsonBody : null, lockedUntil: null })
                .where(at)
                .returning({ id: t.id })
            : db.delete(t).where(at).returning({ id: t.id });
        return (await rows).length;
      };
      await inflight;
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          if ((await run()) === 0) logger.warn({ keyId: claimed.id }, 'idempotency claim was lost before the response was stored');
          return;
        } catch (error) {
          logger.error({ err: error, keyId: claimed.id, attempt }, 'storing the idempotent response failed');
        }
      }
    };

    // Some failure here leaves the key IN_PROGRESS until the lock expires; the response still goes out because the
    // handler's work is already done and a 5xx would only invite a duplicate retry.
    const end = res.end.bind(res) as (...args: unknown[]) => Response;
    let ended = false;
    res.end = ((...args: unknown[]) => {
      if (ended) return end(...args);
      ended = true;
      clearInterval(heartbeat);
      void settle().finally(() => end(...args));
      return res;
    }) as typeof res.end;

    next();
  };
}

/** Deletes idempotency rows past their replay window. Call periodically (API entrypoint now, worker later). */
export async function purgeExpiredIdempotencyKeys(
  { db, clock }: { db: Db; clock: Clock },
  batchSize = 1000,
): Promise<number> {
  const t = idempotencyKeys;
  const expired = db.select({ id: t.id }).from(t).where(lte(t.expiresAt, clock.now())).limit(batchSize);
  const deleted = await db.delete(t).where(inArray(t.id, expired)).returning({ id: t.id });
  return deleted.length;
}
