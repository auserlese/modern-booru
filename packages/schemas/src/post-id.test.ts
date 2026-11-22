import { describe, expect, it } from "vitest";

import { makePostId, parsePostId } from "./post-id";
import { postSchema } from "./post";

describe("PostId", () => {
  it("round-trips a composite id", () => {
    const id = makePostId("danbooru", 123);

    expect(id).toBe("danbooru:123");
    expect(parsePostId(id)).toEqual({ source: "danbooru", nativeId: "123" });
  });

  it("rejects a bare native id and an unknown Source", () => {
    expect(parsePostId("123")).toBeNull();
    expect(parsePostId("nowhere:123")).toBeNull();
    expect(parsePostId("danbooru:")).toBeNull();
  });
});

describe("postSchema", () => {
  it("requires at least one thumb and display rendition", () => {
    const base = {
      id: "danbooru:1",
      source: "danbooru",
      sourceId: "1",
      rating: "g",
      createdAt: "2026-01-01T00:00:00.000-05:00",
      score: 1,
      favCount: 0,
      width: 10,
      height: 10,
      kind: "image",
      tags: [],
      originUrl: null,
      pageUrl: "https://danbooru.donmai.us/posts/1",
      renditions: { thumb: [], display: [] },
    };

    expect(postSchema.safeParse(base).success).toBe(false);
  });
});
