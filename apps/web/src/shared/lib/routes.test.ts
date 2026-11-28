import { describe, expect, it } from "vitest";

import {
  browseHref,
  collectionPostHref,
  followingPostHref,
  forYouHref,
  forYouPostHref,
  isSourceId,
  isSourcePath,
  poolHref,
  poolPostHref,
  poolsHref,
  postHref,
  postIdFromRoute,
} from "./routes";

describe("browseHref", () => {
  it("puts the Source in the path", () => {
    expect(browseHref({})).toBe("/danbooru");
    expect(browseHref({ source: "danbooru", q: "" })).toBe("/danbooru");
    expect(browseHref({ source: "e621" })).toBe("/e621");
  });

  it("carries the query", () => {
    expect(browseHref({ q: "scenery order:score" })).toBe("/danbooru?q=scenery+order%3Ascore");
  });

  it("marks raw mode and leaves it out when off", () => {
    expect(browseHref({ q: "a b", raw: true })).toBe("/danbooru?q=a+b&raw=1");
    expect(browseHref({ q: "a b", raw: false })).toBe("/danbooru?q=a+b");
  });
});

describe("postHref", () => {
  it("nests the detail under its Source and keeps the search", () => {
    expect(postHref("danbooru:123", { q: "moss" })).toBe("/danbooru/posts/123?q=moss");
    expect(postHref("danbooru:123", {})).toBe("/danbooru/posts/123");
    expect(postHref("e621:1", { source: "e621" })).toBe("/e621/posts/1");
  });

  it("addresses the Source's own id, never the composite one", () => {
    expect(postHref("danbooru:123", {})).not.toContain(":");
  });

  it("takes a bare native id, with the Source from the search", () => {
    expect(postHref("123", {})).toBe("/danbooru/posts/123");
    expect(postHref("123", { source: "e621" })).toBe("/e621/posts/123");
  });
});

describe("postIdFromRoute", () => {
  it("composes the composite id the routes and the cache use", () => {
    expect(postIdFromRoute("danbooru", "123")).toBe("danbooru:123");
    expect(postIdFromRoute("e621", "1")).toBe("e621:1");
  });

  it("keeps a composite id that the address already carries", () => {
    expect(postIdFromRoute("e621", "danbooru:123")).toBe("danbooru:123");
  });
});

describe("forYouHref", () => {
  it("keeps the Source in the path", () => {
    expect(forYouHref("danbooru")).toBe("/danbooru/for-you");
    expect(forYouHref("e621")).toBe("/e621/for-you");
  });
});

describe("forYouPostHref", () => {
  it("nests the detail under the For You feed of its Source", () => {
    expect(forYouPostHref("danbooru", "danbooru:123")).toBe("/danbooru/for-you/posts/123");
    expect(forYouPostHref("e621", "e621:1")).toBe("/e621/for-you/posts/1");
  });
});

describe("followingPostHref", () => {
  it("names the Source of the Post, since the feed spans them", () => {
    expect(followingPostHref("danbooru:123")).toBe("/following/danbooru/posts/123");
    expect(followingPostHref("e621:1")).toBe("/following/e621/posts/1");
  });
});

describe("poolsHref and poolHref", () => {
  it("keep the Source in the path and carry the name", () => {
    expect(poolsHref("danbooru")).toBe("/danbooru/pools");
    expect(poolsHref("e621", "cats")).toBe("/e621/pools?name=cats");
    expect(poolHref("danbooru:7001", "danbooru")).toBe("/danbooru/pools/danbooru%3A7001");
    expect(poolHref("e621:5", "e621")).toBe("/e621/pools/e621%3A5");
  });
});

describe("poolPostHref", () => {
  it("nests the detail under the Pool, with the native id", () => {
    expect(poolPostHref("danbooru", "danbooru:7001", "danbooru:123")).toBe(
      "/danbooru/pools/danbooru%3A7001/posts/123"
    );
    expect(poolPostHref("e621", "e621:5", "77")).toBe("/e621/pools/e621%3A5/posts/77");
  });

  it("names the Source of the Post when the id carries one", () => {
    expect(poolPostHref("e621", "danbooru:7001", "danbooru:123")).toBe(
      "/danbooru/pools/danbooru%3A7001/posts/123"
    );
  });
});

describe("isSourceId and isSourcePath", () => {
  it("knows the Sources the API lists", () => {
    expect(isSourceId("danbooru")).toBe(true);
    expect(isSourceId("e621")).toBe(true);
    expect(isSourceId("lol")).toBe(false);
    expect(isSourceId(null)).toBe(false);
  });

  it("reads the first path segment", () => {
    expect(isSourcePath("/danbooru")).toBe(true);
    expect(isSourcePath("/e621/pools")).toBe(true);
    expect(isSourcePath("/settings")).toBe(false);
    expect(isSourcePath("/")).toBe(false);
  });
});

describe("collectionPostHref", () => {
  it("nests the post under its Collection, with the Source and the native id", () => {
    expect(collectionPostHref("abc", "danbooru:1")).toBe("/collections/abc/posts/danbooru/1");
  });
});
