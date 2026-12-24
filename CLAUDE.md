# EventPass

Event ticketing backend, portfolio project. Modular monolith: Node.js 26, Express 5, PostgreSQL 18.7
(source of truth), native PostgreSQL worker. Show justified engineering decisions, not complexity.

Sources of truth, in order: `docs/adr/*.md` (latest decisions), the Software Design Document
(`docs/EventPass-Software-Design-Document.pdf`), the Implementation Blueprint (cited in code as
"blueprint X.Y"). Phase reports live in `docs/*.pdf`.

## Commands

```sh
pnpm install --frozen-lockfile
pnpm lint          # ESLint incl. module boundary rule
pnpm typecheck     # tsc --noEmit
pnpm test:unit     # fails below 80% lines/branches/functions/statements
pnpm test:db       # real PostgreSQL via Testcontainers, needs Docker
pnpm db:generate   # after a schema change; review the SQL by hand
```

Run all four checks before saying work is done. Never claim a test passed unless it was run.

## Decision status

Every decision is APPROVED, PROPOSED, OPEN DECISION or PENDING (design doc legend).
- APPROVED: change only with technical justification and explicit owner approval.
- OPEN DECISION: never assume or silently resolve; surface it.
- Surface conflicts with earlier decisions instead of resolving them quietly.
- Record new decisions as an ADR in `docs/adr/` (next number, same format).

## Code rules

- TypeScript runs on Node type stripping: ESM, `.ts` import extensions, `erasableSyntaxOnly`
  (no enums, no parameter properties, no namespaces). No build step.
- Exact dependency versions only (no `^`/`~`); pin in the phase that adds the package (ADR 0001).
  No new technology or version change without justification and approval.
- Module boundaries (enforced by lint): import another module only via its `index.ts`;
  `src/shared/**` never imports `src/modules/**`; `schema.ts` files may import other modules'
  `persistence/schema.ts` only (ADR 0003). A module never touches another module's repository.
- Errors: throw `AppError` subclasses from `src/shared/errors/app-error.ts`; the error handler in
  `src/shared/http/create-app.ts` renders `{ error: { code, message, details?, requestId } }`.
  Never leak messages, stacks or SQL of unknown errors to clients.
- Business time comes from the injected `Clock`, never `new Date()` / SQL `now()` in logic.
- Config only through `loadEnv()` (`src/config/env.ts`); add variables in the phase that uses them
  and update `.env.example`.
- Logging: Pino via `createLogger`; keep the redaction list; never log secrets or raw tokens.

## Database and concurrency (design doc sections 2, 4)

- Read Committed via `withTransaction` (`src/shared/db/tx.ts`); explicit row locks where needed.
- Reservation + allocation in one transaction; allocation state + inventory counters in one
  transaction; inventory never negative; lock multiple ticket types in a stable order.
- No external API call (payment provider, email) inside a DB transaction.
- State transitions are conditional updates; RELEASED/CONSUMED allocations are terminal.
- Worker (K-16): `FOR UPDATE SKIP LOCKED`, claim and finish in one transaction (no lease, no lease
  token, no jitter), fixed retry delay, FAILED after max attempts, at-least-once, so handlers must
  be idempotent. Exception to the no-external-call rule above: the refund loop calls the provider
  inside its claim transaction (accepted in K-16 because FakePaymentProvider is fast).
- Schema change: edit Drizzle schema, `pnpm db:generate`, review SQL, commit `drizzle/`. CI fails on
  drift. No cascading FKs. Transaction data is never hard-deleted. Migrations forward-only after
  first release (Expand-and-Contract).
- Webhooks: verify signatures on the exact raw bytes before parsing; never store signing secrets.

## Tests

- Layout: `test/unit` (no DB), `test/integration`, `test/api`, `test/concurrency` (real PostgreSQL,
  files run sequentially). Helpers in `test/support` (FixedClock, barrier, buildTestApp, db).
- Controlled clock and synchronization barriers, never sleeps. Concurrency tests use separate
  connections.
- Files only a real DB can exercise may be excluded from unit coverage if `test:db` covers them;
  say so in an ADR.
- Critical business logic (reservation/allocation, overselling, expiry, late payment, webhook
  idempotency, ticket issuance, refund retry, duplicate check-in, outbox/worker recovery) targets
  90% coverage and maps to scenarios CT-01..CT-10.

## Reviewing PRs

Check the change against the rules above and the cited blueprint/ADR sections. Flag: boundary
violations, external calls inside transactions, missing conditional updates, time read outside
`Clock`, leaked error details, unpinned versions, schema changes without a migration, and new logic
without a test. Prefer the smallest change that fully works.
