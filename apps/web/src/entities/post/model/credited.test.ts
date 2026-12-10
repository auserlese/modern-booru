import { describe, expect, it } from "vitest";

import type { Post } from "~/shared/api";

import { creditedExamples } from "./credited";

const post = (id: number, artist: string | null, kind: Post["kind"] = "image", size = 100): Post => ({
  id: `danbooru:${id}`,
  source: "danbooru",
  sourceId: String(id),
  rating: "g",
  createdAt: "2026-01-01T00:00:00.000Z",
  score: 1,
  favCount: 0,
  width: size,
  height: size,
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
  it("keeps the first still image of each named artist, and Posts whose board names no artist", () => {
    const posts = [
      post(1, "a"),
      post(2, "a"),
      post(3, null, "image", 300),
      post(4, "b", "video"),
      post(5, "b"),
      post(6, null, "image", 600),
    ];

    expect(creditedExamples(posts).map((item) => item.id)).toEqual([
      "danbooru:1",
      "danbooru:3",
      "danbooru:5",
      "danbooru:6",
    ]);
  });

  it("takes an unnamed Post of the same size on the same board for a repost of the same piece", () => {
    const posts = [post(1, null, "image", 300), post(2, null, "image", 300), post(3, null, "image", 400)];

    expect(creditedExamples(posts).map((item) => item.id)).toEqual(["danbooru:1", "danbooru:3"]);
  });
});
