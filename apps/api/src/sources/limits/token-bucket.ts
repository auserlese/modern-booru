export type BucketConfig = {
  /** Burst size: how many requests may go at once. */
  capacity: number;
  /** Sustained rate. */
  refillPerSecond: number;
};

export type BucketState = { tokens: number; updatedAtMs: number };

export type Reservation =
  | { granted: true; waitMs: number }
  | { granted: false; retryAfterMs: number };

type Computation =
  | { granted: true; waitMs: number; state: BucketState }
  | { granted: false; retryAfterMs: number };

/**
 * Reserves one token. Reserving can borrow from the future (tokens go negative), which turns into a wait,
 * so concurrent callers queue behind each other instead of racing. A wait longer than `maxWaitMs` is refused
 * without touching the bucket.
 */
export function reserve(
  previous: BucketState | null,
  config: BucketConfig,
  nowMs: number,
  maxWaitMs: number
): Computation {
  const elapsedSeconds = previous ? Math.max(0, nowMs - previous.updatedAtMs) / 1000 : 0;
  const available = previous
    ? Math.min(config.capacity, previous.tokens + elapsedSeconds * config.refillPerSecond)
    : config.capacity;
  const remaining = available - 1;
  const waitMs = remaining >= 0 ? 0 : Math.ceil((-remaining / config.refillPerSecond) * 1000);

  if (waitMs > maxWaitMs) {
    return { granted: false, retryAfterMs: waitMs };
  }

  return { granted: true, waitMs, state: { tokens: remaining, updatedAtMs: nowMs } };
}
