import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../../../src/shared/logging/logger.ts';

function capture() {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(JSON.parse(chunk.toString()) as Record<string, unknown>);
      done();
    },
  });
  return { lines, stream };
}

describe('createLogger', () => {
  it('writes JSON lines and redacts secrets', () => {
    const { lines, stream } = capture();
    const logger = createLogger('info', stream);

    logger.info(
      {
        req: { headers: { authorization: 'Bearer abc', cookie: 'rt=xyz', accept: 'application/json' } },
        res: { headers: { 'set-cookie': 'rt=new' } },
        password: 'hunter2',
        body: { token: 't1', refreshToken: 'r1', raw_body: 'bytes', note: 'kept' },
      },
      'request',
    );

    const line = lines[0] as {
      msg: string;
      req: { headers: Record<string, string> };
      res: { headers: Record<string, string> };
      password: string;
      body: Record<string, string>;
    };
    expect(line.msg).toBe('request');
    expect(line.req.headers.authorization).toBe('[REDACTED]');
    expect(line.req.headers.cookie).toBe('[REDACTED]');
    expect(line.req.headers.accept).toBe('application/json');
    expect(line.res.headers['set-cookie']).toBe('[REDACTED]');
    expect(line.password).toBe('[REDACTED]');
    expect(line.body).toEqual({ token: '[REDACTED]', refreshToken: '[REDACTED]', raw_body: '[REDACTED]', note: 'kept' });
  });

  it('respects the configured level', () => {
    const { lines, stream } = capture();
    const logger = createLogger('warn', stream);
    logger.info('hidden');
    logger.warn('shown');
    expect(lines.map((l) => l.msg)).toEqual(['shown']);
  });
});
