import { parse } from "@unibooru/query";
import { describe, expect, it } from "vitest";

import { hasMetatag, queryTextProperties, riskyRatings, termKind } from "./query-properties";

describe("queryTextProperties", () => {
  it("carries the terms as the address holds them, how many, and whether one is a rating", () => {
    expect(queryTextProperties("blue_hair -rating:g score:>10", false)).toEqual({
      query_terms: "blue_hair -rating:g score:>10",
      term_count: 3,
      has_rating_term: true,
    });
  });

  it("counts a raw search as one term, since it is not parsed", () => {
    expect(queryTextProperties("rating:e blue_hair", true)).toEqual({
      query_terms: "rating:e blue_hair",
      term_count: 1,
      has_rating_term: true,
    });
    expect(queryTextProperties("", true).term_count).toBe(0);
  });

  it("keeps a pasted wall of text short", () => {
    expect(queryTextProperties("a".repeat(500), true).query_terms).toHaveLength(200);
  });
});

describe("what a term is", () => {
  const terms = parse("cat rating:q score:>5 order:score").query.terms;

  it("names the kind of each term", () => {
    expect(terms.map(termKind)).toEqual(["tag", "rating", "score", "meta"]);
  });

  it("tells a plain tag search from one with metatags", () => {
    expect(hasMetatag({ terms })).toBe(true);
    expect(hasMetatag(parse("cat dog").query)).toBe(false);
  });
});

describe("riskyRatings", () => {
  it("lists the ratings asked for beyond general, which Safe mode never returns", () => {
    expect(riskyRatings(parse("rating:q,e").query)).toEqual(["q", "e"]);
    expect(riskyRatings(parse("rating:g,s").query)).toEqual(["s"]);
  });

  it("ignores general, exclusions and plain searches", () => {
    expect(riskyRatings(parse("rating:g").query)).toEqual([]);
    expect(riskyRatings(parse("-rating:e cat").query)).toEqual([]);
  });
});
