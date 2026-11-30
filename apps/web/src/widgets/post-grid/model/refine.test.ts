import { describe, expect, it } from "vitest";

import { mergeTagCounts } from "~/shared/lib/tag-counts";

import { refineChips } from "./refine";

const page = (...names: string[]) => ({
  tagCounts: names.map((name) => ({ name, category: "general" as const, count: 1 })),
});

describe("refineChips", () => {
  const pages = [
    page("a", "b", "c"),
    page("a", "b"),
    page("a", "d"),
    page("a", "b"),
    page("a", "e"),
    page("a", "b", "q"),
  ];
  const counts = mergeTagCounts(pages);

  it("ranks by how many posts carry the tag, and skips what is on every post", () => {
    const chips = refineChips(counts, 6, new Set());

    expect(chips.map((chip) => chip.tag.name)).toEqual(["b"]);
    expect(chips[0]?.share).toBeCloseTo(4 / 6);
  });

  it("skips the tags the search already has", () => {
    expect(refineChips(counts, 6, new Set(["b"]))).toEqual([]);
  });

  it("says nothing about fewer than six posts", () => {
    expect(refineChips(counts, 5, new Set())).toEqual([]);
  });

  it("needs a tag on at least two posts", () => {
    const lone = mergeTagCounts(["a", "b", "c", "d", "e", "f"].map((name) => page(name)));

    expect(refineChips(lone, 6, new Set())).toEqual([]);
  });
});
