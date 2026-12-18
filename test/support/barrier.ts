import type pg from 'pg';

/**
 * Resolves once backend `pid` is waiting on a lock, so a race test knows the second actor
 * is really blocked instead of guessing with a sleep (APPROVED: barriers, not arbitrary sleeps).
 */
export async function waitUntilBlocked(observer: pg.Client, pid: number, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { rowCount } = await observer.query(
      `SELECT 1 FROM pg_stat_activity WHERE pid = $1 AND wait_event_type = 'Lock'`,
      [pid],
    );
    if (rowCount) return;
    await new Promise((resolve) => setTimeout(resolve, 10)); // poll interval, not a timing assumption
  }
  throw new Error(`backend ${pid} did not block on a lock within ${timeoutMs} ms`);
}

export async function backendPid(client: pg.Client): Promise<number> {
  const { rows } = await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
  return rows[0]!.pid;
}
