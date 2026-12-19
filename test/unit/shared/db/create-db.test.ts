import { describe, expect, it } from 'vitest';
import { createDb } from '../../../../src/shared/db/create-db.ts';
import { capturingLogger } from '../../../support/app.ts';

describe('createDb', () => {
  it('logs an idle client error instead of letting it crash the process', async () => {
    const { logger, lines } = capturingLogger();
    const db = createDb('postgres://nobody:nothing@127.0.0.1:1/none', 1, logger); // lazy: nothing connects
    try {
      // With no 'error' listener on the pool, emit would throw, as Node does for an uncaught event.
      expect(() => db.$client.emit('error', new Error('terminating connection'))).not.toThrow();
      expect(lines.join('')).toContain('idle database client error');
    } finally {
      await db.$client.end();
    }
  });
});
