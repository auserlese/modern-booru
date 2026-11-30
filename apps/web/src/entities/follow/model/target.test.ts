import { describe, expect, it } from "vitest";

import { tagTarget } from "./target";

describe("tagTarget", () => {
  it("takes a name as given, without reading it as a Query", () => {
    expect(tagTarget("danbooru", "re:zero")).toEqual({ source: "danbooru", kind: "tag", q: "re:zero", raw: false });
  });
});
