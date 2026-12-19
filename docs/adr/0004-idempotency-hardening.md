# ADR 0004: Idempotency middleware hardening and unit-coverage exclusions

Date: 2026-12-19
Status: Proposed (needs owner approval)

## Context

Review of PR #2 (Phase 3) found four limits in `src/shared/http/idempotency.ts` (blueprint 6.4).

## Decision

1. **All response paths.** `res.end` is wrapped, not only `res.json`, so `send`, `end`, `redirect` and 204
   are stored or released. A stored `null` body is replayed as an empty response of the same status.
   Response headers (`Location`, `ETag`) are still not replayed.
2. **Store failures.** The store is attempted twice and failures are logged with Pino. The response still goes
   out, because the handler's work is already done and a 5xx would invite a duplicate retry. The key then
   stays IN_PROGRESS until the lock expires.
3. **Slow handlers.** While the handler runs, a heartbeat extends `locked_until` (every `LOCK_MS / 3`) under
   the same fence. A retry can take over only when the owner stopped heartbeating (process died), not when it is
   slow. Residual risk: a process that dies after committing business writes but before storing the response
   can still be re-executed after 30 s. Closing that needs the response stored in the same transaction as the
   business write, which belongs to the module that owns the write.
4. **Cleanup.** `purgeExpiredIdempotencyKeys` deletes rows past `expires_at` in batches; the API entrypoint
   runs it hourly. It should move to the worker when the worker exists. Idempotency rows are not transaction
   data, so the no-hard-delete rule does not apply.

## Coverage exclusion

`src/shared/db/tx.ts` and `src/shared/http/idempotency.ts` are excluded from unit coverage because only a real
PostgreSQL can exercise them. `test/integration/transaction.test.ts` and `test/api/idempotency.test.ts`
(`pnpm test:db`) cover them.
