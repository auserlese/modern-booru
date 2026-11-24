import { describe, expect, it } from "vitest";

import { SORTS, sortOf, sortSupported, withSort } from "./sort";

describe("sort", () => {
  it("reads the last order term, and no order as newest", () => {
    expect(sortOf("cat")).toBe("newest");
    expect(sortOf("cat order:score")).toBe("score");
    expect(sortOf("cat order:favs order:random")).toBe("random");
    expect(sortOf("cat order:width")).toBeNull();
  });

  it("replaces the order and keeps the rest of the query", () => {
    expect(withSort("cat -dog order:score", "favs")).toBe("cat -dog order:favs");
    expect(withSort("cat order:score", "newest")).toBe("cat");
    expect(withSort("", "score")).toBe("order:score");
  });

  it("disables a sort the Source cannot produce", () => {
    const favs = SORTS.find((sort) => sort.id === "favs");

    expect(favs && sortSupported(favs, "danbooru")).toBe(true);
    expect(favs && sortSupported(favs, "gelbooru")).toBe(false);
  });
});
