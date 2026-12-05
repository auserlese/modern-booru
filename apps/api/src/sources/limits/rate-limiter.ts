import { Logger } from "@nestjs/common";

import { SourceError } from "../errors";
import type { BucketStore } from "./bucket-store";
import { MemoryBucketStore } from "./bucket-store";
import type { Clock } from "./clock";
import type { BucketConfig } from "./token-bucket";
import { inMilliseconds, inSeconds, TIME_UNIT } from "../../platform/duration";

/** A caller never waits longer than this for a slot; past it the request fails as rate limited. */
export const MAX_WAIT_MS = inMilliseconds(7, TIME_UNIT.SECOND);
const WARN_EVERY_MS = inMilliseconds(30, TIME_UNIT.SECOND);

/**
 * Keeps requests to one Source inside that Source's budget. The shared store is Redis; when Redis is down the
 * limiter falls back to a per-process bucket, which is stricter per instance but never lets traffic through unmetered.
 */
export class RateLimiter {
  private readonly logger = new Logger("RateLimiter");
  private readonly fallback = new MemoryBucketStore();
  private lastWarnedAt = 0;

  constructor(
    private readonly store: BucketStore,
    private readonly clock: Clock
  ) {}

  /** Resolves when the caller may send one request to `key`. */
  async acquire(key: string, config: BucketConfig): Promise<void> {
    const now = this.clock.now();
    let result;

    try {
      result = await this.store.reserve(key, config, now, MAX_WAIT_MS);
    } catch (error) {
      if (now - this.lastWarnedAt > WARN_EVERY_MS) {
        this.lastWarnedAt = now;
        this.logger.warn(
          `Shared rate limit store failed, using the local bucket: ${String(error)}`
        );
      }

      result = await this.fallback.reserve(key, config, now, MAX_WAIT_MS);
    }

    if (!result.granted) {
      throw new SourceError(
        "upstream_rate_limited",
        "Too many requests to this Source; try again shortly.",
        {
          retryAfterSeconds: Math.max(1, Math.ceil(inSeconds(result.retryAfterMs, TIME_UNIT.MILLISECOND))),
        }
      );
    }

    if (result.waitMs > 0) {
      await this.clock.sleep(result.waitMs);
    }
  }
}
