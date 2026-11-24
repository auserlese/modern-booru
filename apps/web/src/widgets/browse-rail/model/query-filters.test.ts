import { describe, expect, it } from "vitest";

import {
  minScore,
  onlyTag,
  ratingLevel,
  readQuery,
  resetFilters,
  tagState,
  withMinScore,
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

  it("sets, reads and clears a minimum score", () => {
    const q = withMinScore(readQuery("cat"), 50);

    expect(minScore(readQuery(q))).toBe(50);
    expect(withMinScore(readQuery(q), 0)).toBe("cat");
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
