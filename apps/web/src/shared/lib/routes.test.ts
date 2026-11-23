import { describe, expect, it } from "vitest";

import { browseHref, postHref } from "./routes";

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
