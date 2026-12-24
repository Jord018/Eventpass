export interface LoopOptions {
  intervalMs: number;
  batchSize: number;
  onError?: (err: unknown) => void;
}

/**
 * K-16: the one loop every worker job uses. `tick` does one batch and returns how many rows it claimed.
 * A full batch means more work is probably waiting, so the next tick starts at once; otherwise the loop
 * sleeps one interval. `stop()` wakes a sleeping loop, lets a running tick finish, and resolves when the
 * loop has exited, so SIGTERM waits for the job in progress and takes no new one.
 */
export function runLoop(tick: () => Promise<number>, { intervalMs, batchSize, onError }: LoopOptions) {
  let stopped = false;
  let wake: (() => void) | undefined;

  const sleep = () =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(finish, intervalMs);
      function finish() {
        clearTimeout(timer);
        wake = undefined;
        resolve();
      }
      wake = finish;
    });

  const exited = (async () => {
    while (!stopped) {
      let claimed = 0;
      try {
        claimed = await tick();
      } catch (err) {
        onError?.(err); // e.g. database down; try again after one interval
      }
      if (!stopped && claimed < batchSize) await sleep();
    }
  })();

  return {
    stop(): Promise<void> {
      stopped = true;
      wake?.();
      return exited;
    },
  };
}
