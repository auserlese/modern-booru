import { describe, expect, it } from "vitest";

import type { Post } from "~/shared/api";

import { creditedExamples } from "./credited";

const post = (id: number, artist: string | null, kind: Post["kind"] = "image"): Post => ({
  id: `danbooru:${id}`,
  source: "danbooru",
  sourceId: String(id),
  rating: "g",
  createdAt: "2026-01-01T00:00:00.000Z",
  score: 1,
  favCount: 0,
  width: 100,
  height: 100,
  kind,
  tags: artist ? [{ name: artist, category: "artist", postCount: null }] : [],
  originUrl: null,
  pageUrl: "https://example.test",
  duration: null,
  video: null,
  blacklistedBy: null,
  renditions: {
    thumb: [{ url: "/t", width: 1, height: 1 }],
    display: [{ url: "/d", width: 1, height: 1 }],
    displayAvif: null,
    poster: null,
    placeholder: { url: "/p", width: 1, height: 1 },
  },
});

describe("credited examples", () => {
  it("keeps the first still image of each named artist and drops what cannot be credited", () => {
    const posts = [post(1, "a"), post(2, "a"), post(3, null), post(4, "b", "video"), post(5, "b"), post(6, "c")];

    expect(creditedExamples(posts).map((item) => item.id)).toEqual([
      "danbooru:1",
      "danbooru:5",
      "danbooru:6",
    ]);
  });
});
