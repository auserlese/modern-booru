/** How hard a reader is leaning toward a Post: `high` is a pointer or finger on its tile, `low` is a tile that sat on screen. */
export type Intent = "high" | "low";

type Options = {
  /** Fetches one Post's detail; a rejection tells the scheduler how the Source is doing. */
  run: (postId: string) => Promise<unknown>;
  /** Whether the detail is already held, so nothing is asked twice. */
  has: (postId: string) => boolean;
  /** Seconds a rate-limited answer asked to wait, or null for any other failure. */
  rateLimitOf: (error: unknown) => number | null;
  concurrency?: number;
  /** Of the concurrent slots, how many `low` intents may hold at once. */
  lowConcurrency?: number;
  /** The queue keeps the freshest intents: past this many, the oldest are dropped. */
  maxQueued?: number;
  /** The least time between two requests starting, so a burst of tiles is spread out for the Source. */
  gapMs?: number;
  /** How long a Post that was asked for is not asked for again. */
  rememberMs?: number;
  /** The pause after a failure that was not a rate limit. */
  failurePauseMs?: number;
  now?: () => number;
  setTimer?: (callback: () => void, ms: number) => unknown;
};

const DEFAULT_RATE_LIMIT_PAUSE_MS = 15_000;

/**
 * Warms Post details a reader is about to open without leaning on the upstream. A Post is asked for once (and again
 * only after `rememberMs`), at most `concurrency` ask at a time, starts are `gapMs` apart, the freshest intent goes
 * first, and a rate-limited or failed answer pauses everything for a while and forgets what was waiting.
 */
export function createPrefetchScheduler({
  run,
  has,
  rateLimitOf,
  concurrency = 2,
  lowConcurrency = 1,
  maxQueued = 6,
  gapMs = 400,
  rememberMs = 5 * 60_000,
  failurePauseMs = 5000,
  now = () => Date.now(),
  setTimer = (callback, ms) => setTimeout(callback, ms),
}: Options) {
  const queued: { id: string; intent: Intent }[] = [];
  const running = new Map<string, Intent>();
  const asked = new Map<string, number>();
  let pausedUntil = 0;
  let lastStart = Number.NEGATIVE_INFINITY;
  let wake = false;

  const lowRunning = () => [...running.values()].filter((intent) => intent === "low").length;

  function next(): { id: string; intent: Intent } | undefined {
    // The freshest high intent first, then the freshest low one, and a low one only while its slot is free.
    for (let index = queued.length - 1; index >= 0; index -= 1) {
      const entry = queued[index];

      if (entry?.intent === "high") {
        queued.splice(index, 1);

        return entry;
      }
    }

    if (lowRunning() >= lowConcurrency) {
      return undefined;
    }

    return queued.pop();
  }

  function pump(): void {
    if (running.size >= concurrency || queued.length === 0) {
      return;
    }

    const wait = Math.max(pausedUntil - now(), lastStart + gapMs - now());

    if (wait > 0) {
      if (!wake) {
        wake = true;
        setTimer(() => {
          wake = false;
          pump();
        }, wait);
      }

      return;
    }

    const entry = next();

    if (!entry) {
      return;
    }

    if (has(entry.id)) {
      pump();

      return;
    }

    lastStart = now();
    running.set(entry.id, entry.intent);
    asked.set(entry.id, now());
    run(entry.id)
      .catch((error: unknown) => {
        // A failed ask is not remembered, so the reader's own open (or a later hover) tries again.
        asked.delete(entry.id);

        const seconds = rateLimitOf(error);

        const pause =
          seconds === null
            ? failurePauseMs
            : seconds > 0
              ? seconds * 1000
              : DEFAULT_RATE_LIMIT_PAUSE_MS;

        pausedUntil = now() + pause;
        queued.length = 0;
      })
      .finally(() => {
        running.delete(entry.id);
        pump();
      });
    pump();
  }

  return {
    /** Notes that the reader is leaning toward this Post. Returns whether it was taken on. */
    request(postId: string, intent: Intent): boolean {
      const remembered = asked.get(postId);

      if (
        running.has(postId) ||
        (remembered !== undefined && now() - remembered < rememberMs) ||
        has(postId)
      ) {
        return false;
      }

      const waiting = queued.findIndex((entry) => entry.id === postId);

      if (waiting !== -1) {
        // Asked again while waiting: it moves to the front, and a press upgrades a mere sighting.
        const [entry] = queued.splice(waiting, 1);

        if (entry) {
          queued.push({ id: postId, intent: intent === "high" ? "high" : entry.intent });
        }
      } else {
        queued.push({ id: postId, intent });

        while (queued.length > maxQueued) {
          queued.shift();
        }
      }

      pump();

      return true;
    },
    /** How many are waiting and how many are on their way, for tests. */
    stats: () => ({ queued: queued.length, running: running.size }),
  };
}

export type PrefetchScheduler = ReturnType<typeof createPrefetchScheduler>;
