# ADR 0005: Phase 4 worker (K-16)

Status: in progress. K-16 was approved by pp on 2026-12-19.

## Decisions

- Workers claim rows with `FOR UPDATE SKIP LOCKED` and finish them in the same transaction. There is no lease,
  lease token, jitter or backoff. A crashed worker's transaction rolls back and PostgreSQL releases the locks,
  so a crash does not count as an attempt.
- Retry waits a fixed `WORKER_RETRY_DELAY_SECONDS` (30). The attempt that reaches the maximum sets `FAILED`.
  Status names: outbox `PENDING, RETRYING, PUBLISHED, FAILED`; webhook `PENDING, RETRYING, PROCESSED, IGNORED, FAILED`;
  refund `PENDING, UNKNOWN, RETRYING, SUCCEEDED, FAILED`. Migration `0001` drops the lease columns and indexes.
- The maximum attempts is a parameter of each loop (outbox and webhook 10, refund 12), not a column read by the
  queue. `outbox_events.max_attempts` stays in the schema but the queue does not read it.
- The refund loop calls the payment provider inside its claim transaction. This is an accepted exception to the
  "no external call in a transaction" rule because the provider is a fast fake.
- Payment schema simplified (migration `0002`, owner request 2026-12-20). The only provider is the fake one, so
  `provider` is gone from `payments` and `webhook_events` and the unique keys are `provider_payment_id` and
  `provider_event_id` alone. `webhook_events` keeps `raw_body` only (the signature is verified before storing and
  the body is parsed when processed). `payments` statuses are `PENDING, SUCCEEDED, FAILED`; `refunds` has no
  `currency` or `succeeded_at`. A refund's currency is its payment's.
- The shared folder is `src/shared/worker/` (was `worker-kit`).

## Coverage exclusion

`src/shared/worker/queue.ts` is excluded from unit coverage because only a real PostgreSQL can exercise
`FOR UPDATE SKIP LOCKED`. `test/integration/worker-queue.test.ts` (`pnpm test:db`) covers it, including two
concurrent claims that must not overlap. SonarCloud merges both reports.
