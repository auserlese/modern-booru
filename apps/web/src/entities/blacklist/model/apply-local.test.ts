import { describe, expect, it } from "vitest";

import type { PostCard } from "~/shared/api";

import { applyLocalBlacklist } from "./apply-local";

const post = (id: string, tags: string[]): PostCard => ({
  id,
  source: "danbooru",
  sourceId: id.split(":")[1] ?? "1",
  rating: "g",
  score: 1,
  favCount: 0,
  width: 10,
  height: 10,
  kind: "image",
  artist: null,
  character: null,
  tagNames: tags,
  mine: null,
  duration: null,
  video: null,
  blacklistedBy: null,
  renditions: {
    thumb: [{ url: "/t", width: 1, height: 1 }],
    poster: null,
    animated: null,
    placeholder: { url: "/p", width: 1, height: 1 },
  },
});

const posts = [post("danbooru:1", ["cat"]), post("danbooru:2", ["dog"])];

describe("applyLocalBlacklist", () => {
  it("blurs: marks matching posts with the entry", () => {
    const result = applyLocalBlacklist(posts, [{ term: "cat", source: null }], "danbooru", "blur");

    expect(result.hidden).toBe(0);
    expect(result.posts.map((p) => p.blacklistedBy)).toEqual(["cat", null]);
  });

  it("hides: drops matching posts and counts them", () => {
    const result = applyLocalBlacklist(
      posts,
      [{ term: "cat", source: "danbooru" }],
      "danbooru",
      "hide"
    );

    expect(result.posts.map((p) => p.id)).toEqual(["danbooru:2"]);
    expect(result.hidden).toBe(1);
  });

  it("shows everything in show mode", () => {
    expect(
      applyLocalBlacklist(posts, [{ term: "cat", source: null }], "danbooru", "show").posts
    ).toEqual(posts);
  });
});
