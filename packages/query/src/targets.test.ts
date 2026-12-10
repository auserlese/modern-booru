import { describe, expect, it } from "vitest";

import type { QueryCapabilities } from "./capabilities";
import { compile, normalize } from "./compile";
import { type MatchablePost, canDecideLocally, matches } from "./match";
import { parse } from "./parse";
import { serialize } from "./serialize";
import { e621Query } from "./targets/e621";
import { gelbooruQuery } from "./targets/gelbooru";
import { moebooruQuery } from "./targets/moebooru";
import { safebooruQuery } from "./targets/safebooru";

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

      return (
        key !== orderPrefix &&
        !(token.includes(":") && caps.freeMetatags.some((free) => caps.metatags[free] === key))
      );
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

const SOURCES: { name: string; caps: QueryCapabilities }[] = [
  { name: "Gelbooru", caps: gelbooruQuery },
  { name: "e621", caps: e621Query },
  { name: "Moebooru", caps: moebooruQuery },
  { name: "Safebooru", caps: safebooruQuery },
];

for (const { name, caps } of SOURCES) {
  const ratings = (["g", "s", "q", "e"] as const).filter(
    (letter) => caps.rating?.values[letter] !== undefined
  );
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
        ).toEqual(
          normalize(q(text))
            .map((t) => serialize({ terms: [t] }))
            .toSorted()
        );
      });
    }

    it("holds for generated queries under tighter and looser limits", () => {
      const pieces = [
        "cat",
        "dog",
        "-bird",
        "-moss",
        "~sky",
        "~night",
        "score:>30",
        "width:>1500",
        "rating:s,q",
        "-rating:e",
        "blue_*",
        "-scenery",
      ];
      let state = 7;
      const next = () => {
        state = (Math.imul(state, 1103515245) + 12345) >>> 0;
        return state / 4294967296;
      };

      for (let round = 0; round < 300; round++) {
        const text = pieces.filter(() => next() < 0.4).join(" ");
        const limited: QueryCapabilities = {
          ...caps,
          tagLimit: [1, 2, 3, null][Math.floor(next() * 4)] ?? null,
        };
        const result = compile(q(text), limited);

        if (!result.ok) {
          throw new Error(
            `${text} with limit ${limited.tagLimit}: ${JSON.stringify(result.error)}`
          );
        }

        // A Source that enforces its own limit gets the whole Query, never a part filtered around the limit.
        if (caps.overLimit === "source") {
          const unlimited = compile(q(text), { ...limited, tagLimit: null });

          expect(unlimited.ok && result.plan.local).toEqual(unlimited.ok && unlimited.plan.local);

          if (result.plan.overLimit) {
            continue;
          }
        }

        const full = posts.filter((post) => matches(post, normalize(q(text))));
        const viaPlan = posts
          .filter((post) => matches(post, result.plan.upstream))
          .filter((post) => matches(post, result.plan.local));

        expect({ text, ids: viaPlan.map((post) => post.id) }).toEqual({
          text,
          ids: full.map((post) => post.id),
        });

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

    expect(result).toMatchObject({
      ok: false,
      error: { kind: "unplaceable", reason: "unsupported" },
    });
  });
});

const e621Text = (text: string) => {
  const result = compile(q(text), e621Query);

  return result.ok ? result.plan.upstreamText : "error";
};

/** A Query of `count` distinct plain tags. */
const tags = (count: number) =>
  Array.from({ length: count }, (_, index) => `tag${index}`).join(" ");

describe("e621 spelling", () => {
  it("keeps ~, wildcards and metatags in e621's words, and orders with _asc", () => {
    expect(e621Text("~cat ~dog favs:>10 type:png order:favs")).toBe(
      "~cat ~dog favcount:>10 filetype:png order:favcount"
    );
    expect(e621Text("cat order:id")).toBe("cat order:id");
    expect(e621Text("cat order:score_asc")).toBe("cat order:score_asc");
    expect(e621Text("rating:g,q cat")).toBe("-rating:e cat");
    expect(e621Text("-rating:e cat")).toBe("-rating:e cat");
  });

  it("decides a ~ wildcard here, since e621 would read it as a literal tag", () => {
    const result = compile(q("~blue_* ~cat dog"), e621Query);

    expect(result.ok && result.plan.upstreamText).toBe("dog");
    expect(result.ok && serialize({ terms: result.plan.local })).toBe("~blue_* ~cat");
  });

  it("sends every tag and lets e621 refuse past its limit, flagging what is over 38", () => {
    expect(compile(q(tags(38)), e621Query)).toMatchObject({
      ok: true,
      plan: { local: [], overLimit: false },
    });
    expect(compile(q(tags(40)), e621Query)).toMatchObject({
      ok: true,
      plan: { local: [], overLimit: true },
    });
  });

  it("has no sensitive rating, so asking for it can only be answered here and matches nothing", () => {
    const result = compile(q("cat rating:s"), e621Query);

    expect(result.ok && result.plan.upstreamText).toBe("cat");
    expect(result.ok && serialize({ terms: result.plan.local })).toBe("rating:s");
  });
});

const moebooruText = (text: string) => {
  const result = compile(q(text), moebooruQuery);

  return result.ok ? result.plan.upstreamText : "error";
};

describe("Moebooru spelling", () => {
  it("spells ratings in full and orders by Moebooru's names", () => {
    expect(moebooruText("cat rating:q score:>5 order:score")).toBe(
      "cat rating:questionable score:>5 order:score"
    );
    expect(moebooruText("cat order:score_asc")).toBe("cat order:score_asc");
    expect(moebooruText("cat order:id")).toBe("cat order:id");
    expect(moebooruText("cat order:id_desc")).toBe("cat order:id_desc");
    expect(moebooruText("rating:g,q cat")).toBe("-rating:explicit cat");
    expect(moebooruText("-rating:e,q")).toBe("-rating:questionable -rating:explicit");
  });

  it("decides ~, favorites and sensitive ratings here, and refuses an order nobody can do", () => {
    expect(moebooruText("~cat ~dog scenery")).toBe("scenery");
    expect(moebooruText("scenery favs:>3")).toBe("scenery");
    expect(compile(q("cat order:favs"), moebooruQuery)).toMatchObject({ ok: false });
    expect(compile(q("cat type:png"), moebooruQuery)).toMatchObject({ ok: false });
  });

  it("keeps four searched tags upstream, leaving room for Safe mode's rating and an order", () => {
    const result = compile(q("a b c d e f"), moebooruQuery);

    expect(result.ok && result.plan.upstreamText).toBe("a b c d");
  });
});

const safebooruText = (text: string) => {
  const result = compile(q(text), safebooruQuery);

  return result.ok ? result.plan.upstreamText : "error";
};

describe("Safebooru spelling", () => {
  const upstream = safebooruText;

  it("is Gelbooru's syntax", () => {
    expect(upstream("cat rating:q order:score width:>1000")).toBe(
      "cat rating:questionable sort:score:desc width:>1000"
    );
    expect(upstream("rating:s,q")).toBe("-rating:general -rating:explicit");
    expect(upstream("~cat ~dog scenery")).toBe("scenery");
  });

  it("spells general as the word its posts carry", () => {
    expect(upstream("cat rating:g")).toBe("cat rating:general");
  });
});
