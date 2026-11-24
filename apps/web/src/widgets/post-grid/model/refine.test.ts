import { describe, expect, it } from "vitest";

import { refineChips } from "./refine";

const post = (...names: string[]) => ({
  tags: names.map((name) => ({ name, category: "general" as const, postCount: null })),
});

describe("refineChips", () => {
  const posts = [
    post("a", "b", "c"),
    post("a", "b"),
    post("a", "d"),
    post("a", "b"),
    post("a", "e"),
    post("a", "b", "q"),
  ];

  it("ranks by how many posts carry the tag, and skips what is on every post", () => {
    const chips = refineChips(posts, new Set());

    expect(chips.map((chip) => chip.tag.name)).toEqual(["b"]);
    expect(chips[0]?.share).toBeCloseTo(4 / 6);
  });

  it("skips the tags the search already has", () => {
    expect(refineChips(posts, new Set(["b"]))).toEqual([]);
  });

  it("says nothing about fewer than six posts", () => {
    expect(refineChips(posts.slice(0, 5), new Set())).toEqual([]);
  });

  it("needs a tag on at least two posts", () => {
    const lone = ["a", "b", "c", "d", "e", "f"].map((name) => post(name));

    expect(refineChips(lone, new Set())).toEqual([]);
  });
});
