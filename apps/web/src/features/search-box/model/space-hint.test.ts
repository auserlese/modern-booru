import { describe, expect, it } from "vitest";
import { parse, serialize } from "@unibooru/query";

import { applyJoin, joinCandidates } from "./space-hint";

const q = (text: string) => parse(text).query;

describe("joinCandidates", () => {
  it("offers the underscore-joined run, longest first", () => {
    const names = joinCandidates(q("kurabi (neijitsu biyori)")).map((window) => window.name);

    expect(names).toEqual(["kurabi_(neijitsu_biyori)", "(neijitsu_biyori)", "kurabi_(neijitsu"]);
  });

  it("offers nothing for a single tag", () => {
    expect(joinCandidates(q("kurabi"))).toEqual([]);
  });

  it("stops at excluded terms, metatags and wildcards", () => {
    expect(joinCandidates(q("a -b c"))).toEqual([]);
    expect(joinCandidates(q("a score:>5 c"))).toEqual([]);
    expect(joinCandidates(q("a b* c"))).toEqual([]);
  });

  it("covers runs in the middle of a search", () => {
    expect(
      joinCandidates(q("-x blue sky -y")).map((window) => [window.start, window.name])
    ).toEqual([[1, "blue_sky"]]);
  });
});

describe("applyJoin", () => {
  it("replaces the run in place", () => {
    const query = q("-x kurabi (neijitsu biyori) score:>5");
    const window = joinCandidates(query).find((candidate) => candidate.length === 3);

    expect(window).toBeDefined();
    expect(serialize(applyJoin(query, window ?? { start: 0, length: 0, name: "" }))).toBe(
      "-x kurabi_(neijitsu_biyori) score:>5"
    );
  });

  it("does not double a tag already in the search", () => {
    const query = q("blue sky blue_sky");

    expect(serialize(applyJoin(query, { start: 0, length: 2, name: "blue_sky" }))).toBe("blue_sky");
  });
});
