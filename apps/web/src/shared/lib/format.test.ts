import { describe, expect, it } from "vitest";

import { formatDuration } from "./format";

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
