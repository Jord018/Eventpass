import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// Proves the boundary rule (blueprint 2.3 rule 1) with in-memory files, so no failing fixture lives in the repo.
const eslint = new ESLint();

async function boundaryErrors(filePath: string, importPath: string) {
  const [result] = await eslint.lintText(`import { x } from '${importPath}';\nexport { x };\n`, { filePath });
  return (result?.messages ?? []).filter((m) => m.ruleId === 'no-restricted-imports').map((m) => m.message);
}

describe('module boundary lint rule', () => {
  it.each([
    ['src/modules/reservation/application/create.ts', '../../ticket/persistence/repository.ts'],
    ['src/modules/reservation/create.ts', '../ticket/domain/stock.ts'],
    ['src/entrypoints/api.ts', '../modules/payment/http/routes.ts'],
  ])('%s may not import %s', async (file, target) => {
    expect(await boundaryErrors(file, target)).toEqual([
      expect.stringContaining('Import another module only through its index.ts.'),
    ]);
  });

  it.each([
    ['src/modules/reservation/application/create.ts', '../../ticket/index.ts'],
    ['src/modules/reservation/application/create.ts', '../persistence/repository.ts'],
    ['src/entrypoints/api.ts', '../modules/payment/index.ts'],
    ['src/modules/ticket/application/issue.ts', '../../../shared/errors/app-error.ts'],
  ])('%s may import %s', async (file, target) => {
    expect(await boundaryErrors(file, target)).toEqual([]);
  });

  it.each([
    ['src/modules/reservation/application/create.ts', '../../ticket/persistence/schema.ts'],
    ['src/modules/order/persistence/schema.ts', '../../reservation/index.ts'],
    ['src/shared/worker-kit/schema.ts', '../../modules/auth/index.ts'],
  ])('%s may not import %s (schema whitelist covers schema files only)', async (file, target) => {
    expect(await boundaryErrors(file, target)).toHaveLength(1);
  });

  it.each([
    ['src/modules/order/persistence/schema.ts', '../../reservation/persistence/schema.ts'],
    ['src/shared/worker-kit/schema.ts', '../../modules/auth/persistence/schema.ts'],
    ['src/db/schema.ts', '../modules/ticket/persistence/schema.ts'],
  ])('schema file %s may import %s for cross-module FKs', async (file, target) => {
    expect(await boundaryErrors(file, target)).toEqual([]);
  });

  it('forbids shared infrastructure from importing any module', async () => {
    expect(await boundaryErrors('src/shared/db/tx.ts', '../../modules/ticket/index.ts')).toEqual([
      expect.stringContaining('Shared infrastructure must not import feature modules.'),
    ]);
  });
});
