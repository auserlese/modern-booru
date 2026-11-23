/** A poll lands within this share of the interval either side, so followed searches do not all hit a Source on the same second. */
export const JITTER_SHARE = 0.1;

export type ScheduleInput = {
  now: number;
  intervalMs: number;
  /** Polls that failed in a row, this one included. Zero after a success. */
  failures: number;
  backoffMs: number;
  /** A number in [0, 1), the only randomness. */
  random: number;
};

/**
 * When a followed search is read next. After a success: one interval, spread by the jitter. After failures:
 * the backoff doubling per failure, never longer than the interval, so a Source that is down is not hammered
 * and one that recovers is noticed within an interval.
 */
export function nextPollAt({ now, intervalMs, failures, backoffMs, random }: ScheduleInput): number {
  if (failures > 0) {
    return now + Math.min(backoffMs * 2 ** (failures - 1), intervalMs);
  }

  const spread = (random * 2 - 1) * JITTER_SHARE;

  return now + Math.round(intervalMs * (1 + spread));
}

/** What a poll that finished counts as: still ok while failures are few, failed once they keep coming. */
export function stateAfterFailure(failures: number, failedAfter: number): "failed" | null {
  return failures >= failedAfter ? "failed" : null;
}
