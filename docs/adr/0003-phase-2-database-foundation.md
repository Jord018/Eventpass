# ADR 0003: Phase 2 database foundation

Date: 2026-12-18
Status: Accepted for Phase 2, except OD-18 and OD-25, which follow the blueprint recommendation and
still need the owner's approval

## Context

Phase 2 builds the 15 tables of blueprint section 3 in Drizzle, one reviewed initial migration, a
migrate entrypoint, and tests that prove the approved constraints exist and work.

## Decisions

| Topic | Decision |
| --- | --- |
| drizzle-kit | 0.31.11 (dev dependency), with drizzle-orm 0.45.4. Its esbuild postinstall is allowed in `pnpm-workspace.yaml` |
| RDB-02 | Drizzle Kit generated every constraint correctly: expression unique index `lower(email)`, partial indexes, both composite FKs and all CHECKs. `drizzle/0000_initial.sql` needs no hand-edited SQL |
| OD-18 (proposed) | `outbox_events` and `idempotency_keys` live in `src/shared/worker-kit/schema.ts`. Its FK to `users` means a shared schema file imports `modules/auth/persistence/schema.ts` |
| OD-25 (proposed) | No trigger guarding RELEASED or CONSUMED allocations; conditional updates and tests instead |
| Lint | Files named `schema.ts` may import other modules only at `persistence/schema.ts` (blueprint 3.10). Every other file keeps the index.ts-only rule, and shared non-schema files still cannot import modules |
| bytea | Drizzle 0.45 has no bytea column, so `src/shared/db/columns.ts` defines one with `customType`; values are Buffers |
| Money | `bigint` with `mode: 'number'`: exact up to 2^53, far above any minor-unit amount here |
| Migrations | `src/db/migrate.ts` is the single code path, used by `pnpm migrate` (the entrypoint) and by the test global setup |
| Drift | CI job `fast` runs `pnpm db:generate` and fails if it writes anything under `drizzle/` |

## Coverage

Schema files are declarations that only a real database can exercise. They are excluded from the
unit coverage run (`test:unit`) and covered by the db run instead, where a test compares each
table's declared checks, uniques, FKs and indexes with the migrated database. SonarCloud merges both
reports, so the new code is still measured.

## Consequences

- A schema change needs `pnpm db:generate` and a hand review of the new SQL before commit.
- Before the first release the initial migration may still be regenerated (blueprint Phase 2);
  after it, migrations are forward-only.
