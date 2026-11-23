import { describe, expect, it } from "vitest";

import { browseHref, collectionPostHref, poolHref, poolsHref, postHref } from "./routes";

describe("browseHref", () => {
  it("leaves defaults out", () => {
    expect(browseHref({})).toBe("/");
    expect(browseHref({ source: "danbooru", q: "" })).toBe("/");
  });

  it("carries the query", () => {
    expect(browseHref({ q: "scenery order:score" })).toBe("/?q=scenery+order%3Ascore");
  });

  it("marks raw mode and leaves it out when off", () => {
    expect(browseHref({ q: "a b", raw: true })).toBe("/?q=a+b&raw=1");
    expect(browseHref({ q: "a b", raw: false })).toBe("/?q=a+b");
  });
});

describe("postHref", () => {
  it("keeps the search so the grid behind the detail stays the same", () => {
    expect(postHref("danbooru:123", { q: "moss" })).toBe("/posts/danbooru%3A123?q=moss");
    expect(postHref("danbooru:123", {})).toBe("/posts/danbooru%3A123");
  });
});

describe("poolsHref and poolHref", () => {
  it("leave the default Source out and keep the name", () => {
    expect(poolsHref("danbooru")).toBe("/pools");
    expect(poolsHref("e621", "cats")).toBe("/pools?source=e621&name=cats");
    expect(poolHref("danbooru:7001", "danbooru")).toBe("/pools/danbooru%3A7001");
    expect(poolHref("e621:5", "e621")).toBe("/pools/e621%3A5?source=e621");
  });
});

describe("collectionPostHref", () => {
  it("nests the post under its Collection", () => {
    expect(collectionPostHref("abc", "danbooru:1")).toBe("/collections/abc/posts/danbooru%3A1");
  });
});
