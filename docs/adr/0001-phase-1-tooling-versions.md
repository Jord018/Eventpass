# ADR 0001: Phase 1 tooling and exact versions

Date: 2026-12-18
Status: Accepted for Phase 1 (versions for later phases are pinned when they are added)

## Context

The blueprint (Phase 0, R-01 and R-04) asks for exact versions installed and run on Node.js 26.
Phase 1 needs only tooling, Zod and Pino.

## Decision

| Package | Version | Note |
| --- | --- | --- |
| Node.js | 26.13.1 (local) | `engines.node >=26` |
| pnpm | 12.29.0 | `packageManager`; Node 26 ships without Corepack, so pnpm is installed with `npm i -g pnpm@12.29.0` locally and by `pnpm/action-setup` in CI |
| typescript | 6.0.3 | Not 7.x: typescript-eslint 8.76.0 supports `>=4.8.4 <6.1.0` |
| eslint | 10.17.0 | |
| @eslint/js | 10.0.1 | |
| typescript-eslint | 8.76.0 | |
| globals | 17.15.0 | |
| vitest, @vitest/coverage-v8 | 5.1.2 | APPROVED 5.1.x |
| zod | 4.6.7 | APPROVED 4.6.x |
| pino | 10.4.0 | APPROVED 10.4.x |
| @types/node | 26.6.12 | |

TypeScript runs directly on Node 26 type stripping (`erasableSyntaxOnly`), and imports use `.ts`
extensions. No build step is needed to run the app; `rewriteRelativeImportExtensions` keeps a
`tsc` build possible if Phase 13 needs one.

The module boundary rule uses ESLint's built-in `no-restricted-imports` with a regex (K-11).

## Verified

On 2026-12-18 on Windows with Node 26.13.1: `pnpm install`, `pnpm lint`, `pnpm typecheck` and
`pnpm test:unit` (32 tests) passed. CI on GitHub has not run yet.
