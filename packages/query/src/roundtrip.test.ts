import { describe, expect, it } from "vitest";

import {
  type Mode,
  type NumberTest,
  type NumericKey,
  type Term,
  numericKeys,
  orderDefaultDirection,
  orderFields,
  ratingValues,
  typeValues,
} from "./ast";
import { parse } from "./parse";
import { serialize } from "./serialize";

/** Seeded, so a failure names a seed that reproduces it. No dependency for what a dozen lines do. */
function rng(seed: number) {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;

    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Random = () => number;
const int = (random: Random, max: number) => Math.floor(random() * max);
function pick<T>(random: Random, items: readonly [T, ...T[]]): T {
  return items[int(random, items.length)] ?? items[0];
}

const WORDS: readonly [string, ...string[]] = [
  "cat",
  "long_hair",
  "1girl",
  "hatsune_miku_(vocaloid)",
  ":d",
  "fate/grand_order",
  "a",
  "x-y",
  "re:zero",
  "score:5",
  "order:x",
  "-dash",
];

function tagName(random: Random): string {
  const base = pick(random, WORDS);

  return random() < 0.2 ? `${base.replace(/^[-~]/, "")}*` : base;
}

function numberTest(random: Random): NumberTest {
  const a = int(random, 2000) - 100;

  switch (int(random, 3)) {
    case 0:
      return { kind: "cmp", op: pick(random, ["=", ">", ">=", "<", "<="] as const), value: a };
    case 1:
      return { kind: "range", min: a, max: a + int(random, 500) };
    default:
      return random() < 0.5
        ? { kind: "range", min: a, max: null }
        : { kind: "range", min: null, max: a };
  }
}

function term(random: Random): Term {
  const mode: Mode = pick(random, ["and", "and", "not", "or"] as const);

  switch (int(random, 5)) {
    case 0:
    case 1:
      return { kind: "tag", mode, name: tagName(random) };
    case 2: {
      const key: NumericKey = pick(random, numericKeys);
      const test: NumberTest =
        key === "pool" ? { kind: "cmp", op: "=", value: int(random, 999) } : numberTest(random);

      return { kind: "numeric", mode, key, test };
    }
    case 3: {
      const rating = random() < 0.5;
      const pool: readonly string[] = rating ? ratingValues : typeValues;
      const chosen = pool.filter((_, index) => index === 0 || random() < 0.4);

      return { kind: "set", mode, key: rating ? "rating" : "type", values: chosen };
    }
    default: {
      const field = pick(random, orderFields);

      return {
        kind: "order",
        field,
        dir:
          field === "random"
            ? orderDefaultDirection[field]
            : pick(random, ["asc", "desc"] as const),
      };
    }
  }
}

describe("round trip", () => {
  it("parse(serialize(ast)) gives the ast back, for 2000 generated queries", () => {
    for (let seed = 1; seed <= 2000; seed++) {
      const random = rng(seed);
      const terms = Array.from({ length: int(random, 7) }, () => term(random));
      const text = serialize({ terms });
      const back = parse(text);

      expect({ seed, issues: back.issues }).toEqual({ seed, issues: [] });
      expect({ seed, terms: back.query.terms }).toEqual({ seed, terms });
    }
  });

  it("serialize is stable: reparsing canonical text changes nothing, for any input including garbage", () => {
    const alphabet: readonly [string, ...string[]] = [
      '"',
      " ",
      "-",
      "~",
      "*",
      ":",
      ">",
      "<",
      "=",
      ".",
      "a",
      "z",
      "1",
      "9",
      "_",
      ",",
      "score",
      "order",
      "rating",
    ];

    for (let seed = 1; seed <= 3000; seed++) {
      const random = rng(seed + 10_000);
      const input = Array.from({ length: int(random, 14) }, () => pick(random, alphabet)).join("");
      const once = serialize(parse(input).query);
      const twice = serialize(parse(once).query);

      expect({ seed, input, twice }).toEqual({ seed, input, twice: once });
    }
  });

  it("never throws and always accounts for every non-space character", () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const random = rng(seed + 50_000);
      const input = Array.from({ length: int(random, 30) }, () =>
        String.fromCodePoint(32 + int(random, 100))
      ).join("");
      const { query, spans } = parse(input);
      const covered = spans.reduce(
        (sum, span) => sum + input.slice(span.start, span.end).replaceAll(/\s/g, "").length,
        0
      );

      expect(spans).toHaveLength(query.terms.length);
      expect(covered).toBe(input.replaceAll(/\s/g, "").length);
    }
  });
});
