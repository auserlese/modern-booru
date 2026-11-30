import { describe, expect, it } from "vitest";

import { IMPORT_SHARE, JITTER, nextRequestDelayMs, retryDelayMs } from "./pace";

const danbooru = { capacity: 10, refillPerSecond: 1 };

describe("import pacing", () => {
  it("asks at half the Source's refill rate on average", () => {
    expect(nextRequestDelayMs(danbooru, () => 0.5)).toBe(1000 / IMPORT_SHARE);
    expect(nextRequestDelayMs({ capacity: 5, refillPerSecond: 2 }, () => 0.5)).toBe(1000);
  });

  it("strays by at most the jitter either way, so requests never land on a beat", () => {
    expect(nextRequestDelayMs(danbooru, () => 0)).toBe(2000 * (1 - JITTER));
    expect(nextRequestDelayMs(danbooru, () => 0.999_999)).toBe(Math.round(2000 * (1 + JITTER)));
  });

  it("never spends more than the share of the bucket, even on its shortest waits", () => {
    const fastest = nextRequestDelayMs(danbooru, () => 0);

    expect(1000 / fastest).toBeLessThan(danbooru.refillPerSecond);
  });

  it("waits at least as long as the Source asked, adding jitter on top", () => {
    expect(retryDelayMs(20, () => 0)).toBe(20_000);
    expect(retryDelayMs(20, () => 0.999_999)).toBeLessThanOrEqual(25_000);
  });
});
