import { describe, expect, it } from "vitest";

import { ratingAttribute } from "./rating";

describe("ratingAttribute", () => {
  it("carries the rating", () => {
    expect(ratingAttribute("g")).toEqual({ "data-rating": "g" });
    expect(ratingAttribute("e")).toEqual({ "data-rating": "e" });
  });

  it("says unknown when the data has no rating", () => {
    expect(ratingAttribute(null)).toEqual({ "data-rating": "unknown" });
  });
});
