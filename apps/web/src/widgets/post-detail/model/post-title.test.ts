import { describe, expect, it } from "vitest";

import type { Post } from "@/shared/api";

import { postCredits, postTitle } from "./post-title";

const withTags = (tags: [string, Post["tags"][number]["category"]][]): Pick<Post, "tags"> => ({
  tags: tags.map(([name, category]) => ({ name, category, postCount: null })),
});

describe("postTitle", () => {
  it("prefers the first character, then the first series, else null", () => {
    expect(
      postTitle(withTags([["touhou", "copyright"], ["hakurei_reimu", "character"]]))
    ).toBe("hakurei reimu");
    expect(postTitle(withTags([["touhou", "copyright"]]))).toBe("touhou");
    expect(postTitle(withTags([["solo", "general"]]))).toBeNull();
  });
});

describe("postCredits", () => {
  it("lists every artist and the first series", () => {
    expect(
      postCredits(
        withTags([
          ["a", "artist"],
          ["b", "artist"],
          ["s1", "copyright"],
          ["s2", "copyright"],
        ])
      )
    ).toEqual({ artists: ["a", "b"], series: "s1" });
  });
});
