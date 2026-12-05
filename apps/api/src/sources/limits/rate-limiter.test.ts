import { describe, expect, it } from "vitest";

import { SourceError } from "../errors";
import { MemoryBucketStore } from "./bucket-store";
import type { Clock } from "./clock";
import { MAX_WAIT_MS, RateLimiter } from "./rate-limiter";
import type { BucketConfig } from "./token-bucket";

const config: BucketConfig = { capacity: 10, refillPerSecond: 1 };

/** Time only moves when something sleeps, so a test that "waits a minute" takes no time. */
function fakeClock(): Clock & { elapsedMs(): number } {
  let now = 1_000_000;
  const start = now;

  return {
    now: () => now,
    sleep: (ms) => {
      now += ms;
      return Promise.resolve();
    },
    elapsedMs: () => now - start,
  };
}

describe("RateLimiter", () => {
  it("lets a burst of the bucket's capacity through without waiting", async () => {
    const clock = fakeClock();
    const limiter = new RateLimiter(new MemoryBucketStore(), clock);

    for (let i = 0; i < config.capacity; i++) {
      await limiter.acquire("danbooru", config);
    }

    expect(clock.elapsedMs()).toBe(0);
  });

  it("holds the sustained rate to the refill rate once the burst is spent", async () => {
    const clock = fakeClock();
    const limiter = new RateLimiter(new MemoryBucketStore(), clock);
    const sent: number[] = [];

    for (let i = 0; i < 40; i++) {
      await limiter.acquire("danbooru", config);
      sent.push(clock.now());
    }

    // 40 requests: 10 in the burst, the other 30 at 1 per second.
    expect(clock.elapsedMs()).toBe(30_000);

    // No one-second window ever holds more than the burst plus the refill (never above Danbooru's 10 per second).
    for (const at of sent) {
      expect(sent.filter((other) => other >= at && other < at + 1000).length).toBeLessThanOrEqual(
        10
      );
    }
  });

  it("queues concurrent callers behind the budget and refuses the ones that would wait too long", async () => {
    const clock = fakeClock();
    const limiter = new RateLimiter(new MemoryBucketStore(), clock);
    const outcomes = await Promise.allSettled(
      Array.from({ length: 20 }, () => limiter.acquire("danbooru", config))
    );
    const refused = outcomes.filter((outcome) => outcome.status === "rejected");

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(
      10 + MAX_WAIT_MS / 1000
    );
    expect(refused).toHaveLength(20 - (10 + MAX_WAIT_MS / 1000));
    expect(refused[0]?.status === "rejected" && refused[0].reason).toMatchObject({
      code: "upstream_rate_limited",
      retryAfterSeconds: MAX_WAIT_MS / 1000 + 1,
    });
  });

  it("keeps a budget per Source", async () => {
    const clock = fakeClock();
    const limiter = new RateLimiter(new MemoryBucketStore(), clock);

    for (let i = 0; i < 10; i++) {
      await limiter.acquire("danbooru", config);
    }

    await limiter.acquire("gelbooru", config);

    expect(clock.elapsedMs()).toBe(0);
  });

  it("falls back to a local bucket when the shared store fails, and still limits", async () => {
    const clock = fakeClock();
    const broken = { reserve: () => Promise.reject(new Error("redis down")) };
    const limiter = new RateLimiter(broken, clock);

    for (let i = 0; i < 12; i++) {
      await limiter.acquire("danbooru", config);
    }

    expect(clock.elapsedMs()).toBe(2000);
  });

  it("throws a typed error", async () => {
    const limiter = new RateLimiter(new MemoryBucketStore(), fakeClock());
    const results = await Promise.allSettled(
      Array.from({ length: 30 }, () => limiter.acquire("danbooru", config))
    );
    const failure = results.find((result) => result.status === "rejected");

    expect(failure?.status === "rejected" && failure.reason).toBeInstanceOf(SourceError);
  });
});
