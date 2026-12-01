import { describe, expect, it } from "vitest";

import { pageMeta } from "./page-meta";
import { pageTitle } from "./page-title";
import { readSourceCookie } from "./source-cookie";

describe("pageTitle", () => {
  it("puts the page before the app", () => {
    expect(pageTitle("Browse")).toBe("Browse | Unibooru");
  });

  it("is the app's name alone without a page", () => {
    expect(pageTitle()).toBe("Unibooru");
    expect(pageTitle(null, "")).toBe("Unibooru");
  });
});

describe("pageMeta", () => {
  it("keeps a visitor's own page out of search results", () => {
    expect(pageMeta("Settings", { noindex: true })).toContainEqual({ name: "robots", content: "noindex" });
    expect(pageMeta("About")).not.toContainEqual({ name: "robots", content: "noindex" });
  });
});

describe("readSourceCookie", () => {
  it("finds the remembered Source among other cookies", () => {
    expect(readSourceCookie("a=1; unibooru_source=gelbooru; b=2")).toBe("gelbooru");
  });

  it("ignores a Source the API does not know and a missing cookie", () => {
    expect(readSourceCookie("unibooru_source=nowhere")).toBeNull();
    expect(readSourceCookie(null)).toBeNull();
  });
});
