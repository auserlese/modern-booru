import { describe, expect, it } from "vitest";

import type { Post } from "~/shared/api";

import { exampleFeed } from "./example-feed";

type Category = Post["tags"][number]["category"];

const post = (id: number, tags: [string, Category][], kind: Post["kind"] = "image"): Post => ({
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
  tags: tags.map(([name, category]) => ({ name, category, postCount: null })),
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

describe("the For You example", () => {
  const posts = [
    post(1, [["touhou", "copyright"], ["1girl", "general"], ["scenery", "general"], ["large_breasts", "general"]]),
    post(2, [["touhou", "copyright"], ["1girl", "general"], ["scenery", "general"], ["night", "general"]]),
    post(3, [["genshin_impact", "copyright"], ["night", "general"], ["large_breasts", "general"]]),
    post(4, [["original", "copyright"], ["umbrella", "general"]]),
    post(5, [["touhou", "copyright"]], "video"),
  ];

  it("leans toward the shared series first, then the shared general tags that say something about taste", () => {
    expect(exampleFeed(posts).likes.map((tag) => tag.name)).toEqual([
      "touhou",
      "genshin_impact",
      "original",
      "scenery",
      "night",
    ]);
  });

  it("gives each still Post its series and one liked tag as the reason, and marks the rest as exploring", () => {
    const { picks } = exampleFeed([
      ...posts,
      post(6, [["unknown", "general"]]),
    ]);

    expect(picks.map(({ post: { id }, reason }) => [id, reason])).toEqual([
      ["danbooru:1", { because: ["touhou", "scenery"], explore: false }],
      ["danbooru:2", { because: ["touhou", "scenery"], explore: false }],
      ["danbooru:3", { because: ["genshin_impact", "night"], explore: false }],
      ["danbooru:4", { because: ["original"], explore: false }],
      ["danbooru:6", { because: [], explore: true }],
    ]);
  });
});
