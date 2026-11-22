import { describe, expect, it } from "vitest";

import { parseQuery } from "./index";

describe("parseQuery", () => {
  it("splits on whitespace and drops empty terms", () => {
    expect(parseQuery("  blue_hair   solo ").terms).toEqual(["blue_hair", "solo"]);
  });

  it("returns no terms for an empty query", () => {
    expect(parseQuery("").terms).toEqual([]);
  });
});
