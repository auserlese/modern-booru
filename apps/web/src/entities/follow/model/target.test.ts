import { describe, expect, it } from "vitest";

import { followTargetOf, tagTarget } from "./target";

describe("followTargetOf", () => {
  it("follows a lone required tag as a tag, lowercased and with underscores", () => {
    expect(followTargetOf("danbooru", "  Long_Hair ", false)).toEqual({
      source: "danbooru",
      kind: "tag",
      q: "long_hair",
      raw: false,
    });
  });

  it("follows anything bigger as a search, as typed", () => {
    expect(followTargetOf("danbooru", "cat -dog", false)).toMatchObject({ kind: "search", q: "cat -dog" });
    expect(followTargetOf("danbooru", "cat*", false)).toMatchObject({ kind: "search" });
    expect(followTargetOf("danbooru", "~cat", false)).toMatchObject({ kind: "search" });
    expect(followTargetOf("danbooru", "score:>10", false)).toMatchObject({ kind: "search" });
  });

  it("keeps raw text a raw search and offers nothing for an empty one", () => {
    expect(followTargetOf("gelbooru", "cat", true)).toEqual({
      source: "gelbooru",
      kind: "search",
      q: "cat",
      raw: true,
    });
    expect(followTargetOf("danbooru", "   ", false)).toBeNull();
  });
});

describe("tagTarget", () => {
  it("takes a name as given, without reading it as a Query", () => {
    expect(tagTarget("danbooru", "re:zero")).toEqual({ source: "danbooru", kind: "tag", q: "re:zero", raw: false });
  });
});
