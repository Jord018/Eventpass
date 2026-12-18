# EventPass

Event ticketing backend: a modular monolith on Node.js 26, Express, PostgreSQL and a native PostgreSQL worker.

## Requirements

- Node.js 26
- pnpm 12 (`npm i -g pnpm@12.29.0`; Node 26 has no Corepack)

## Commands

```sh
pnpm install --frozen-lockfile
pnpm lint        # ESLint, including the module boundary rule
pnpm typecheck   # tsc --noEmit
pnpm test:unit   # Vitest unit project; fails below 80% coverage (ADR 0002)
pnpm test:db     # PostgreSQL 18.7 via Testcontainers (needs Docker)
pnpm db:generate # after a schema change: writes the next SQL migration to drizzle/, review it by hand
pnpm migrate     # applies pending migrations (needs the variables in .env.example)
pnpm start:api   # needs the variables in .env.example
```

Decisions are recorded in `docs/adr/`.
