/** A Post counts as seen after this long on screen without a break. */
export const SEEN_DWELL_MS = 1000;
/** Reports are at most this far apart, except a flush. */
export const SEEN_BATCH_MS = 5000;
/** The most ids one report names; the API refuses more. */
export const SEEN_MAX_IDS = 100;

type SeenTrackerOptions = { dwellMs?: number; batchMs?: number; maxIds?: number };

/**
 * Decides which Posts the reader looked at. A Post enters when enough of its tile is in view and leaves when it
 * stops being; one that stays in view for `dwellMs` is seen, once. Seen Posts wait for the next report, which is
 * at most every `batchMs`. Pure: the caller supplies the clock.
 */
export function createSeenTracker({
  dwellMs = SEEN_DWELL_MS,
  batchMs = SEEN_BATCH_MS,
  maxIds = SEEN_MAX_IDS,
}: SeenTrackerOptions = {}) {
  const entered = new Map<string, number>();
  const known = new Set<string>();
  let pending: string[] = [];
  let lastReport = Number.NEGATIVE_INFINITY;

  const settle = (now: number) => {
    for (const [id, since] of entered) {
      if (now - since >= dwellMs) {
        entered.delete(id);
        known.add(id);
        pending.push(id);
      }
    }
  };

  return {
    enter(id: string, now: number) {
      if (!known.has(id) && !entered.has(id)) {
        entered.set(id, now);
      }
    },

    leave(id: string, now: number) {
      settle(now);
      entered.delete(id);
    },

    /** The page lost the reader (hidden tab): every dwell starts over. */
    leaveAll(now: number) {
      settle(now);
      entered.clear();
    },

    /** The ids to report now, or none while the last report is too recent. */
    due(now: number): string[][] {
      settle(now);

      if (pending.length === 0 || now - lastReport < batchMs) {
        return [];
      }

      return this.flush(now);
    },

    /** Everything seen and not yet reported, in reports of at most `maxIds`. */
    flush(now: number): string[][] {
      settle(now);

      const batches: string[][] = [];

      for (let at = 0; at < pending.length; at += maxIds) {
        batches.push(pending.slice(at, at + maxIds));
      }

      if (batches.length > 0) {
        lastReport = now;
      }

      pending = [];

      return batches;
    },
  };
}
