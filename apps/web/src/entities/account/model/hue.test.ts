import { describe, expect, it } from "vitest";

import { hueOf } from "./hue";

describe("hueOf", () => {
  it("is stable and within a colour wheel", () => {
    expect(hueOf("reader1")).toBe(hueOf("reader1"));
    expect(hueOf("reader1")).toBeGreaterThanOrEqual(0);
    expect(hueOf("reader1")).toBeLessThan(360);
  });

  it("tells different names apart", () => {
    expect(hueOf("alice")).not.toBe(hueOf("bob"));
  });
});
