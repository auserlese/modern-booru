import { describe, expect, it } from "vitest";

import { golden, goldenInvalid } from "./fixtures";
import { parse } from "./parse";
import { serialize } from "./serialize";

describe("parse and serialize, golden fixtures", () => {
  for (const { name, input, terms, canonical } of golden) {
    it(`${name}: ${JSON.stringify(input)}`, () => {
      const result = parse(input);

      expect(result.query.terms).toEqual(terms);
      expect(result.issues).toEqual([]);
      expect(serialize(result.query)).toBe(canonical);
      expect(parse(canonical).query.terms).toEqual(terms);
    });
  }
});

describe("invalid input", () => {
  for (const { name, input, issues } of goldenInvalid) {
    it(`${name}: ${JSON.stringify(input)}`, () => {
      const result = parse(input);

      expect(
        result.issues.map(({ reason, text, span }) => ({
          reason,
          text,
          start: span.start,
          end: span.end,
        }))
      ).toEqual(issues);

      for (const issue of result.issues) {
        expect(input.slice(issue.span.start, issue.span.end)).toBe(issue.text);
      }

      expect(serialize(result.query)).toBe(
        result.query.terms.length === 0 ? "" : serialize(parse(serialize(result.query)).query)
      );
    });
  }

  it("keeps every other term valid", () => {
    const { query } = parse("cat score:x dog");

    expect(query.terms.map((term) => term.kind)).toEqual(["tag", "invalid", "tag"]);
  });
});

describe("spans", () => {
  it("point at each term in the original text", () => {
    const text = '  cat   -"long hair"  score:>5 ';
    const { query, spans } = parse(text);

    expect(spans).toHaveLength(query.terms.length);
    expect(spans.map((span) => text.slice(span.start, span.end))).toEqual([
      "cat",
      '-"long hair"',
      "score:>5",
    ]);
  });
});
