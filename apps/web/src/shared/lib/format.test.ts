import { describe, expect, it } from "vitest";

import { formatAgo, formatDuration } from "./format";

describe("formatDuration", () => {
  it("reads like a player", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(7.9)).toBe("0:07");
    expect(formatDuration(205)).toBe("3:25");
    expect(formatDuration(3729)).toBe("1:02:09");
  });

  it("never goes negative", () => {
    expect(formatDuration(-4)).toBe("0:00");
  });
});

describe("formatAgo", () => {
  const now = Date.parse("2026-12-02T12:00:00.000Z");
  const before = (seconds: number) => new Date(now - seconds * 1000).toISOString();

  it("says now under a minute, then the largest unit that fits", () => {
    expect(formatAgo(before(20), now)).toBe("now");
    expect(formatAgo(before(5 * 60), now)).toBe("5 minutes ago");
    expect(formatAgo(before(3 * 3600), now)).toBe("3 hours ago");
    expect(formatAgo(before(86_400), now)).toBe("yesterday");
    expect(formatAgo(before(10 * 86_400), now)).toBe("last week");
  });
});
