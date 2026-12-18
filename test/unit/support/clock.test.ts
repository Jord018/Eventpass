import { describe, expect, it } from 'vitest';
import { systemClock } from '../../../src/shared/clock/clock.ts';
import { FixedClock } from '../../support/clock.ts';

describe('clocks', () => {
  it('FixedClock stays put until advanced and hands out copies', () => {
    const clock = new FixedClock('2026-01-01T00:00:00.000Z');
    const first = clock.now();
    first.setFullYear(1999);
    expect(clock.now().toISOString()).toBe('2026-01-01T00:00:00.000Z');
    clock.advance(600_000);
    expect(clock.now().toISOString()).toBe('2026-01-01T00:10:00.000Z');
  });

  it('systemClock returns the current time', () => {
    const before = Date.now();
    const now = systemClock.now().getTime();
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(Date.now());
  });
});
