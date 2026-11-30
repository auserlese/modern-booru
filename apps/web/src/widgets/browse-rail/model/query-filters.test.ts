import { describe, expect, it } from "vitest";

import {
  menuFilterCount,
  onlyTag,
  ratingLevel,
  ratingLevelsFor,
  readQuery,
  resetFilters,
  tagState,
  scoreBounds,
  withScoreBounds,
  withoutMenuFilters,
  withRating,
  withTag,
  withoutTag,
} from "./query-filters";

describe("sidebar filters as search terms", () => {
  it("sets and replaces the rating without touching the other terms", () => {
    const safe = withRating(readQuery("cat order:score"), "safe");

    expect(ratingLevel(readQuery(safe))).toBe("safe");
    expect(readQuery(safe).terms).toHaveLength(3);
    expect(ratingLevel(readQuery(withRating(readQuery(safe), "sensitive")))).toBe("sensitive");
    expect(withRating(readQuery(safe), "all")).toBe("cat order:score");
  });

  it("offers questionable and explicit only when Safe mode is off", () => {
    expect(ratingLevelsFor(true)).toEqual(["all", "safe", "sensitive"]);
    expect(ratingLevelsFor(false)).toEqual(["all", "safe", "sensitive", "questionable", "explicit"]);

    for (const level of ["questionable", "explicit"] as const) {
      expect(ratingLevel(readQuery(withRating(readQuery("cat"), level)))).toBe(level);
    }

    expect(withRating(readQuery("cat"), "explicit")).toBe("cat rating:e");
  });

  it("sets, reads and clears the score bounds", () => {
    const min = withScoreBounds(readQuery("cat"), { min: 50, max: null });
    const both = withScoreBounds(readQuery(min), { min: 50, max: 200 });
    const max = withScoreBounds(readQuery("cat"), { min: null, max: 20 });

    expect(min).toBe("cat score:>=50");
    expect(scoreBounds(readQuery(min))).toEqual({ min: 50, max: null });
    expect(scoreBounds(readQuery(both))).toEqual({ min: 50, max: 200 });
    expect(scoreBounds(readQuery(max))).toEqual({ min: null, max: 20 });
    expect(withScoreBounds(readQuery(both), { min: null, max: null })).toBe("cat");
  });

  it("counts and resets the menu's filters but not the tags or the sort", () => {
    const q = readQuery("cat rating:g score:>=10 order:score");

    expect(menuFilterCount(q)).toBe(2);
    expect(menuFilterCount(readQuery("cat"))).toBe(0);
    expect(withoutMenuFilters(q)).toBe("cat order:score");
  });

  it("adds, excludes and narrows to a tag", () => {
    expect(tagState(readQuery(withTag(readQuery("a"), "b_c")), "b_c")).toBe("included");
    expect(tagState(readQuery(withoutTag(readQuery("b_c"), "b_c")), "b_c")).toBe("excluded");
    expect(withTag(readQuery("-b_c"), "b_c")).toBe("b_c");
    expect(onlyTag("b_c")).toBe("b_c");
  });

  it("reset drops filters and keeps the sort", () => {
    expect(resetFilters(readQuery("cat rating:g score:>=10 order:score"))).toBe("order:score");
  });
});
