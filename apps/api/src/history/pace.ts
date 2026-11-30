import type { BucketConfig } from "../sources/limits/token-bucket";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";

/** The part of a key's request budget an import spends, so the person's own browsing on that key stays fast. */
export const IMPORT_SHARE = 0.5;
/** How far each wait strays from the average, either way, so requests do not land on a fixed beat. */
export const JITTER = 0.25;

/**
 * How long to wait before the next page: at `IMPORT_SHARE` of the Source's refill rate, the import never drains the
 * bucket, so the limiter never makes it wait and the Source never sees a burst.
 */
export function nextRequestDelayMs(bucket: BucketConfig, random: () => number = Math.random): number {
  const average = inMilliseconds(1, TIME_UNIT.SECOND) / (bucket.refillPerSecond * IMPORT_SHARE);

  return Math.round(average * (1 - JITTER + random() * 2 * JITTER));
}

/** A wait the Source asked for (Retry-After), never shortened: jitter only adds to it. */
export function retryDelayMs(retryAfterSeconds: number, random: () => number = Math.random): number {
  return Math.round(inMilliseconds(retryAfterSeconds, TIME_UNIT.SECOND) * (1 + random() * JITTER));
}
