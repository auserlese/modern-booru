import { describe, expect, it } from "vitest";

import type { QueryCapabilities } from "./capabilities";
import { compile, normalize } from "./compile";
import { type MatchablePost, canDecideLocally, matches } from "./match";
import { parse } from "./parse";
import { serialize } from "./serialize";
import { gelbooruQuery } from "./targets/gelbooru";

const q = (text: string) => parse(text).query;

const VOCAB = ["cat", "dog", "bird", "moss", "sky", "blue_eyes", "blue_hair", "scenery", "night"];

/** A corpus with known tags and numbers, standing in for a Source's database. Ratings are the ones the Source has. */
function corpus(ratings: readonly ("g" | "s" | "q" | "e")[], size: number): MatchablePost[] {
  let state = 4242;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  return Array.from({ length: size }, (_, index) => ({
    id: 10_000 - index,
    tags: VOCAB.filter(() => next() < 0.3),
    score: Math.floor(next() * 200) - 20,
    favs: null,
    width: 500 + Math.floor(next() * 3500),
    height: 500 + Math.floor(next() * 3500),
    rating: ratings[Math.floor(next() * ratings.length)] ?? "s",
  }));
}

/** The tokens the Source counts against its tag limit in the text it was sent. */
function counted(text: string, caps: QueryCapabilities): number {
  return text
    .split(" ")
    .filter(Boolean)
    .filter((token) => {
      const key = token.replace(/^[-~]/, "").split(":")[0] ?? "";
      const orderPrefix = (caps.orderPrefix ?? "order:").replace(":", "");

      return key !== orderPrefix && !(token.includes(":") && caps.freeMetatags.some((free) => caps.metatags[free] === key));
    }).length;
}

const QUERIES = [
  "cat dog bird",
  "cat dog bird moss -sky",
  "cat -dog -bird -moss",
  "~cat ~dog ~bird moss",
  "scenery ~blue_eyes ~blue_hair night",
  "blue_* night scenery",
  "cat score:>50 width:>=2000 height:<3000",
  "cat dog score:10..90 rating:g,s",
  "-cat -dog score:>100 id:..9500",
  "rating:s cat sky night",
  "rating:g cat",
  "scenery -rating:e moss sky",
  "rating:s,q scenery",
  "~cat ~dog -bird score:>0 width:1000..2000",
  "cat dog bird moss sky night scenery",
  "cat favs:>5",
];

const SOURCES: { name: string; caps: QueryCapabilities }[] = [{ name: "Gelbooru", caps: gelbooruQuery }];

for (const { name, caps } of SOURCES) {
  const ratings = (["g", "s", "q", "e"] as const).filter((letter) => caps.rating?.values[letter] !== undefined);
  const posts = corpus(ratings, 600);

  describe(`${name}: local filtering plus upstream equals the full query`, () => {
    for (const text of QUERIES) {
      it(text, () => {
        const result = compile(q(text), caps);

        if (!result.ok) {
          throw new Error(`${text}: ${JSON.stringify(result.error)}`);
        }

        const { plan } = result;
        const full = posts.filter((post) => matches(post, normalize(q(text))));
        // The Source evaluates exactly the terms it was sent, and refuses more than its tag limit.
        const viaPlan = posts
          .filter((post) => matches(post, plan.upstream))
          .filter((post) => matches(post, plan.local));

        if (caps.tagLimit !== null) {
          expect(counted(plan.upstreamText, caps)).toBeLessThanOrEqual(caps.tagLimit);
        }

        expect(viaPlan.map((post) => post.id)).toEqual(full.map((post) => post.id));
        expect(plan.local.every(canDecideLocally)).toBe(true);
        expect(
          [...plan.upstream, ...plan.local].map((t) => serialize({ terms: [t] })).toSorted()
        ).toEqual(normalize(q(text)).map((t) => serialize({ terms: [t] })).toSorted());
      });
    }

    it("holds for generated queries under tighter and looser limits", () => {
      const pieces = ["cat", "dog", "-bird", "-moss", "~sky", "~night", "score:>30", "width:>1500", "rating:s,q", "-rating:e", "blue_*", "-scenery"];
      let state = 7;
      const next = () => {
        state = (Math.imul(state, 1103515245) + 12345) >>> 0;
        return state / 4294967296;
      };

      for (let round = 0; round < 300; round++) {
        const text = pieces.filter(() => next() < 0.4).join(" ");
        const limited: QueryCapabilities = { ...caps, tagLimit: [1, 2, 3, null][Math.floor(next() * 4)] ?? null };
        const result = compile(q(text), limited);

        if (!result.ok) {
          throw new Error(`${text} with limit ${limited.tagLimit}: ${JSON.stringify(result.error)}`);
        }

        const full = posts.filter((post) => matches(post, normalize(q(text))));
        const viaPlan = posts
          .filter((post) => matches(post, result.plan.upstream))
          .filter((post) => matches(post, result.plan.local));

        expect({ text, ids: viaPlan.map((post) => post.id) }).toEqual({ text, ids: full.map((post) => post.id) });

        if (limited.tagLimit !== null) {
          expect(counted(result.plan.upstreamText, limited)).toBeLessThanOrEqual(limited.tagLimit);
        }
      }
    });
  });
}

const gelbooruText = (text: string) => {
  const result = compile(q(text), gelbooruQuery);

  return result.ok ? result.plan.upstreamText : "error";
};

describe("Gelbooru spelling", () => {
  const upstream = gelbooruText;

  it("spells ratings in full, orders as sort:field:dir, and leaves ~ and favs to us", () => {
    expect(upstream("cat rating:q order:score")).toBe("cat rating:questionable sort:score:desc");
    expect(upstream("rating:g,s")).toBe("-rating:questionable -rating:explicit");
    expect(upstream("order:id")).toBe("sort:id:asc");
    expect(upstream("~cat ~dog scenery")).toBe("scenery");
    expect(upstream("scenery favs:>3")).toBe("scenery");
  });

  it("refuses what neither side can decide", () => {
    const result = compile(q("cat order:favs"), gelbooruQuery);

    expect(result).toMatchObject({ ok: false, error: { kind: "unplaceable", reason: "unsupported" } });
  });
});

