import { describe, expect, it } from "vitest";

import { MAX_LEAD_SCREENS, MIN_LEAD_SCREENS, prefetchLead } from "./prefetch-lead";

describe("prefetchLead", () => {
  it("keeps a screen and a half ahead of a viewer who is not moving", () => {
    expect(prefetchLead({ viewportHeight: 800, speed: 0, latencyMs: 1500 })).toBe(MIN_LEAD_SCREENS * 800);
  });

  it("covers the distance scrolled while a page is on its way", () => {
    // 2000 px/s for 2 s is 4000 px, plus the margin: past the floor, under the ceiling on a tall phone.
    const lead = prefetchLead({ viewportHeight: 1000, speed: 2000, latencyMs: 2000 });

    expect(lead).toBeGreaterThan(4000);
    expect(lead).toBeLessThanOrEqual(MAX_LEAD_SCREENS * 1000);
  });

  it("never asks for further ahead than the ceiling", () => {
    expect(prefetchLead({ viewportHeight: 700, speed: 20_000, latencyMs: 8000 })).toBe(MAX_LEAD_SCREENS * 700);
  });

  it("ignores an upward scroll", () => {
    expect(prefetchLead({ viewportHeight: 800, speed: -3000, latencyMs: 4000 })).toBe(MIN_LEAD_SCREENS * 800);
  });
});
