import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runLoop } from '../../../../src/shared/worker/loop.ts';

// K-16: one plain loop. Controlled timers, no real waiting.
describe('runLoop', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const opts = { intervalMs: 1_000, batchSize: 20 };

  it('waits one interval between ticks when there was no work', async () => {
    const tick = vi.fn(async () => 0);
    const loop = runLoop(tick, opts);
    await vi.advanceTimersByTimeAsync(0);
    expect(tick).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(tick).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(tick).toHaveBeenCalledTimes(2);
    await loop.stop();
  });

  it('ticks again at once when the batch was full', async () => {
    const tick = vi.fn(async () => (tick.mock.calls.length < 3 ? 20 : 0));
    const loop = runLoop(tick, opts);
    await vi.advanceTimersByTimeAsync(0);
    expect(tick).toHaveBeenCalledTimes(3); // two full batches, then an empty one, no waiting in between
    await loop.stop();
  });

  it('waits the interval after a partial batch', async () => {
    const tick = vi.fn(async () => 5);
    const loop = runLoop(tick, opts);
    await vi.advanceTimersByTimeAsync(0);
    expect(tick).toHaveBeenCalledTimes(1);
    await loop.stop();
  });

  it('stop() while idle returns without waiting out the interval and ticks no more', async () => {
    const tick = vi.fn(async () => 0);
    const loop = runLoop(tick, opts);
    await vi.advanceTimersByTimeAsync(0);
    await loop.stop(); // resolves with the fake clock still at 0
    await vi.advanceTimersByTimeAsync(10_000);
    expect(tick).toHaveBeenCalledTimes(1);
  });

  it('stop() during a tick waits for that tick, then does not start another', async () => {
    let finish!: () => void;
    const tick = vi.fn(() => new Promise<number>((resolve) => (finish = () => resolve(20))));
    const loop = runLoop(tick, opts);
    await vi.advanceTimersByTimeAsync(0);
    let stopped = false;
    const stopping = loop.stop().then(() => (stopped = true));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(stopped).toBe(false); // the in-flight job is still running
    finish();
    await stopping;
    expect(tick).toHaveBeenCalledTimes(1); // the full batch did not trigger another tick
  });

  it('reports a failed tick, waits the interval and carries on', async () => {
    const boom = new Error('db down');
    const tick = vi.fn<() => Promise<number>>().mockRejectedValueOnce(boom).mockResolvedValue(0);
    const onError = vi.fn();
    const loop = runLoop(tick, { ...opts, onError });
    await vi.advanceTimersByTimeAsync(0);
    expect(onError).toHaveBeenCalledWith(boom);
    expect(tick).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(tick).toHaveBeenCalledTimes(2);
    await loop.stop();
  });

  it('stop() can be called twice', async () => {
    const loop = runLoop(async () => 0, opts);
    await vi.advanceTimersByTimeAsync(0);
    await loop.stop();
    await expect(loop.stop()).resolves.toBeUndefined();
  });
});
