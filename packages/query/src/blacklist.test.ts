import { describe, expect, it } from "vitest";

import { blacklistedBy, compileBlacklist, parseBlacklistEntry } from "./blacklist";

const post = { id: 1, tags: ["1girl", "gore", "scenery"], score: 3, favs: 0, width: 10, height: 10, rating: "e" };

describe("parseBlacklistEntry", () => {
  it("normalizes and accepts tags, wildcards, tag groups and metatags", () => {
    expect(parseBlacklistEntry("  Gore ")).toMatchObject({ ok: true, text: "gore" });
    expect(parseBlacklistEntry("a b").ok).toBe(true);
    expect(parseBlacklistEntry("blood*").ok).toBe(true);
    expect(parseBlacklistEntry("rating:e").ok).toBe(true);
  });

  it("refuses what could hide everything or cannot be decided", () => {
    expect(parseBlacklistEntry("")).toMatchObject({ ok: false, reason: "empty" });
    expect(parseBlacklistEntry("-solo")).toMatchObject({ ok: false, reason: "needs_required_term" });
    expect(parseBlacklistEntry("~a ~b")).toMatchObject({ ok: false, reason: "unsupported_term" });
    expect(parseBlacklistEntry("order:score")).toMatchObject({ ok: false });
    expect(parseBlacklistEntry("score:>x")).toMatchObject({ ok: false, reason: "invalid" });
  });
});

describe("blacklistedBy", () => {
  const list = compileBlacklist(["solo", "gore -guro", "rating:q", "not a valid ~"]);

  it("names the first entry that matches", () => {
    expect(blacklistedBy(list, post)).toBe("gore -guro");
    expect(blacklistedBy(list, { ...post, tags: ["solo"] })).toBe("solo");
  });

  it("returns null when nothing matches", () => {
    expect(blacklistedBy(list, { ...post, tags: ["1girl"], rating: "g" })).toBeNull();
  });
});
