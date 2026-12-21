import { describe, expect, it } from "vitest";
import { parse, tagTerm } from "@unibooru/query";

import { canAdd, tagBudget } from "./tag-budget";

const q = (text: string) => parse(text).query;

describe("tagBudget", () => {
  it("counts tags and excluded tags against Danbooru's two", () => {
    expect(tagBudget(q("blue_sky"), "danbooru", false)).toMatchObject({
      used: 1,
      limit: 2,
      full: false,
      hard: true,
    });
    expect(tagBudget(q("blue_sky -long_hair"), "danbooru", false)).toMatchObject({
      used: 2,
      full: true,
      over: false,
    });
    expect(tagBudget(q("a b c"), "danbooru", false)).toMatchObject({
      used: 3,
      full: true,
      over: true,
    });
  });

  it("does not count order or the metatags Danbooru leaves free", () => {
    expect(tagBudget(q("blue_sky score:>50 rating:g order:score"), "danbooru", false).used).toBe(1);
  });

  it("counts the metatags a Source does not list as free", () => {
    expect(tagBudget(q("blue_sky favs:>5"), "danbooru", false).used).toBe(2);
  });

  it("follows the Credential when the limit differs", () => {
    expect(tagBudget(q("a b c d e"), "gelbooru", false)).toMatchObject({
      limit: 4,
      over: true,
      hard: false,
    });
    expect(tagBudget(q("a b c d e"), "gelbooru", true)).toMatchObject({
      limit: null,
      over: false,
      full: false,
    });
  });

  it("ignores invalid terms", () => {
    expect(tagBudget(q('a "unclosed'), "danbooru", false).used).toBe(1);
  });
});

describe("canAdd", () => {
  it("refuses a third tag on Danbooru, whatever its mode", () => {
    expect(canAdd(q("a"), tagTerm("b"), "danbooru", false)).toBe(true);
    expect(canAdd(q("a b"), tagTerm("c"), "danbooru", false)).toBe(false);
    expect(canAdd(q("a b"), tagTerm("c", "not"), "danbooru", false)).toBe(false);
  });

  it("lets a free metatag in when the tags are full", () => {
    const free = parse("score:>5").query.terms.at(0);

    expect(free).toBeDefined();
    expect(free && canAdd(q("a b"), free, "danbooru", false)).toBe(true);
  });

  it("never blocks a Source that filters locally", () => {
    expect(canAdd(q("a b c d"), tagTerm("e"), "gelbooru", false)).toBe(true);
  });
});
