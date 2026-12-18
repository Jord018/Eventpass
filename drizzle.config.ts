import { defineConfig } from 'drizzle-kit';

// Generate only. Migrations run through src/entrypoints/migrate.ts; never `drizzle-kit push` on a shared database.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
