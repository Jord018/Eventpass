import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../../src/config/env.ts';

const valid = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgres://eventpass:secret@localhost:5432/eventpass',
  CURRENCY: 'THB',
};

describe('loadEnv', () => {
  it('parses a valid environment and applies defaults', () => {
    expect(loadEnv(valid)).toEqual({
      ...valid,
      LOG_LEVEL: 'info',
      PORT: 3000,
      DB_POOL_MAX: 10,
      RESERVATION_TTL_SECONDS: 600,
      MAX_TICKETS_PER_ORDER: 5,
      WORKER_POLL_INTERVAL_MS: 1000,
      WORKER_BATCH_SIZE: 20,
      WORKER_MAX_ATTEMPTS: 10,
      WORKER_RETRY_DELAY_SECONDS: 30,
    });
  });

  it('coerces numeric variables from strings', () => {
    const env = loadEnv({ ...valid, DB_POOL_MAX: '4', RESERVATION_TTL_SECONDS: '120', MAX_TICKETS_PER_ORDER: '2' });
    expect([env.DB_POOL_MAX, env.RESERVATION_TTL_SECONDS, env.MAX_TICKETS_PER_ORDER]).toEqual([4, 120, 2]);
  });

  it.each(Object.keys(valid))('fails when required %s is missing', (name) => {
    const env: Record<string, string> = { ...valid };
    delete env[name];
    expect(() => loadEnv(env)).toThrow(name);
  });

  it.each([
    ['NODE_ENV', 'staging'],
    ['DATABASE_URL', 'mysql://localhost/eventpass'],
    ['CURRENCY', 'thb'],
    ['DB_POOL_MAX', '0'],
    ['RESERVATION_TTL_SECONDS', '-1'],
    ['MAX_TICKETS_PER_ORDER', '1.5'],
    ['LOG_LEVEL', 'verbose'],
    ['WORKER_POLL_INTERVAL_MS', '0'],
    ['WORKER_BATCH_SIZE', '0'],
    ['WORKER_MAX_ATTEMPTS', '2.5'],
    ['WORKER_RETRY_DELAY_SECONDS', '0'],
  ])('rejects malformed %s', (name, value) => {
    expect(() => loadEnv({ ...valid, [name]: value })).toThrow(name);
  });

  it('never echoes the database password in the error', () => {
    expect(() => loadEnv({ ...valid, NODE_ENV: 'bad' })).not.toThrow(/secret/);
  });
});
