import { describe, expect, it } from "vitest";

import { JITTER_SHARE, nextPollAt, stateAfterFailure } from "./schedule";

const base = { now: 1_000_000, intervalMs: 900_000, failures: 0, backoffMs: 60_000 };

const after = (failures: number) => nextPollAt({ ...base, failures, random: 0.9 }) - base.now;

describe("nextPollAt", () => {
  it("waits one interval after a success, jittered within a tenth either way", () => {
    expect(nextPollAt({ ...base, random: 0.5 })).toBe(base.now + base.intervalMs);
    expect(nextPollAt({ ...base, random: 0 })).toBe(base.now + base.intervalMs * (1 - JITTER_SHARE));
    expect(nextPollAt({ ...base, random: 0.999999 })).toBeLessThanOrEqual(
      base.now + base.intervalMs * (1 + JITTER_SHARE)
    );
  });

  it("doubles the backoff per failure and never passes the interval", () => {
    expect([1, 2, 3, 4].map(after)).toEqual([60_000, 120_000, 240_000, 480_000]);
    expect(after(5)).toBe(900_000);
    expect(after(30)).toBe(900_000);
  });
});

describe("stateAfterFailure", () => {
  it("only calls a search failed once failures reach the threshold", () => {
    expect(stateAfterFailure(2, 3)).toBeNull();
    expect(stateAfterFailure(3, 3)).toBe("failed");
  });
});
