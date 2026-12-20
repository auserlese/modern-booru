import { describe, expect, it } from "vitest";

import type { Query, Term } from "./ast";
import { type Plan, compile, normalize } from "./compile";
import { type MatchablePost, canDecideLocally, matches } from "./match";
import { parse } from "./parse";
import { applyRelations } from "./relations";
import { serialize } from "./serialize";
import { danbooruQuery } from "./targets/danbooru";
import type { QueryCapabilities } from "./capabilities";

const q = (text: string): Query => parse(text).query;

function plan(
  text: string,
  caps: QueryCapabilities = danbooruQuery,
  tagCounts?: Map<string, number>
) {
  const result = compile(q(text), caps, tagCounts ? { tagCounts } : {});

  if (!result.ok) {
    throw new Error(`expected a plan for ${text}: ${JSON.stringify(result.error)}`);
  }

  return result.plan;
}

/** Danbooru's table with its limit treated as our guess, the way Gelbooru's and Moebooru's are. */
const guessed: QueryCapabilities = { ...danbooruQuery, overLimit: "local" };

describe("compile for Danbooru", () => {
  it("sends a short query untouched", () => {
    expect(plan("scenery -moss")).toMatchObject({ upstreamText: "scenery -moss", local: [] });
  });

  it("translates metatags and orders to Danbooru's spelling", () => {
    expect(plan("favs:>=10 rating:g type:png order:favs").upstreamText).toBe(
      "favcount:>=10 rating:g filetype:png order:favcount"
    );
    expect(plan("order:id").upstreamText).toBe("order:id");
    expect(plan("order:id_desc").upstreamText).toBe("order:id_desc");
    expect(plan("order:score_asc").upstreamText).toBe("order:score_asc");
    expect(plan("comments:>2").upstreamText).toBe("comment_count:>2");
  });

  it("keeps rating, type, score and order free of the two tag limit", () => {
    expect(plan("cat dog rating:g type:png score:>5 order:score").local).toEqual([]);
  });

  it("sends every term past the two-tag limit and lets Danbooru decide, never filtering around it", () => {
    const result = plan("a b c d -moss ~cat ~dog favs:>5");

    expect(result.upstreamText).toBe("a b c d -moss ~cat ~dog favcount:>5");
    expect(result.local).toEqual([]);
    expect(result.overLimit).toBe(true);
  });

  it("flags only a Query past the limit, free metatags not counted", () => {
    expect(plan("cat dog rating:g score:>5 order:score").overLimit).toBe(false);
    expect(plan("cat dog -moss").overLimit).toBe(true);
  });

  it("past a guessed limit, keeps the rarest tags upstream and filters the rest here", () => {
    const counts = new Map([
      ["scenery", 900_000],
      ["moss", 5_000],
      ["highres", 6_000_000],
    ]);
    const result = plan("scenery moss highres", guessed, counts);

    expect(result.upstreamText).toBe("scenery moss");
    expect(result.local).toEqual(q("highres").terms);
    expect(result.overLimit).toBe(false);
  });

  it("past a guessed limit without counts, keeps the first written tags upstream", () => {
    const result = plan("a b c d", guessed);

    expect(result.upstreamText).toBe("a b");
    expect(serialize({ terms: result.local })).toBe("c d");
  });

  it("past a guessed limit, sends exclusions local before it spends a slot on them", () => {
    const result = plan("cat dog -moss", guessed);

    expect(result.upstreamText).toBe("cat dog");
    expect(serialize({ terms: result.local })).toBe("-moss");
  });

  it("moves a whole ~ group together or not at all", () => {
    expect(plan("~cat ~dog", guessed).upstreamText).toBe("~cat ~dog");

    const result = plan("rare ~cat ~dog", guessed);

    expect(result.upstreamText).toBe("rare");
    expect(serialize({ terms: result.local })).toBe("~cat ~dog");
  });

  it("past a guessed limit, applies favs, width, height and id locally", () => {
    const result = plan("a b favs:>5 width:>=1000", guessed);

    expect(result.upstreamText).toBe("a b");
    expect(serialize({ terms: result.local })).toBe("favs:>5 width:>=1000");
  });

  it("past a guessed limit, returns a typed error when the overflow can only be decided by the Source", () => {
    const result = compile(q("a comments:>2 comments:<9 pool:5"), guessed);

    expect(result).toMatchObject({
      ok: false,
      error: { kind: "unplaceable", reason: "tag_limit", limit: 2 },
    });
    expect(
      !result.ok && result.error.kind === "unplaceable" && serialize({ terms: result.error.terms })
    ).toBe("pool:5");
  });

  it("past a guessed limit, gives pinned metatags their slot before anything flexible", () => {
    expect(plan("a b pool:5", guessed).upstreamText).toBe("a pool:5");
    expect(plan("a b pool:5", guessed).local.length).toBe(1);
  });

  it("errors for an order the Source cannot do", () => {
    expect(compile(q("cat order:width"), danbooruQuery)).toMatchObject({
      ok: false,
      error: { kind: "unplaceable", reason: "unsupported" },
    });
  });

  it("does not offer order:random on Danbooru, whose /posts.json answers it with a 500 every time", () => {
    expect(danbooruQuery.orders.random).toBeUndefined();
    expect(compile(q("cat order:random"), danbooruQuery)).toMatchObject({
      ok: false,
      error: { kind: "unplaceable", reason: "unsupported" },
    });
  });

  it("errors on invalid terms and names them", () => {
    const result = compile(q("cat score:x -"), danbooruQuery);

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.kind).toBe("invalid");
    expect(!result.ok && result.error.kind === "invalid" && result.error.terms).toHaveLength(2);
  });

  it("keeps only the last order and drops duplicates", () => {
    expect(plan("cat cat order:score order:favs").upstreamText).toBe("cat order:favcount");
  });

  it("applies what a Source without wildcards or ~ cannot take, locally", () => {
    const bare: QueryCapabilities = {
      ...danbooruQuery,
      wildcards: false,
      or: false,
      tagLimit: null,
    };
    const result = plan("blue_* ~cat ~dog cat2", bare);

    expect(result.upstreamText).toBe("cat2");
    expect(serialize({ terms: result.local })).toBe("blue_* ~cat ~dog");
  });
});

describe("relations", () => {
  const relations = {
    aliases: { kitty: "cat" },
    implications: { cat: ["feline", "animal"], feline: ["animal"] },
  };

  it("renames an alias to the tag posts carry", () => {
    expect(serialize(applyRelations(q("kitty -sky"), relations))).toBe("cat -sky");
  });

  it("drops a required tag another required tag implies, saving a slot", () => {
    expect(serialize(applyRelations(q("cat feline animal moss"), relations))).toBe("cat moss");
  });

  it("drops an excluded tag whose implied tag is already excluded", () => {
    expect(serialize(applyRelations(q("-cat -feline"), relations))).toBe("-feline");
  });

  it("leaves unrelated and OR terms alone", () => {
    expect(serialize(applyRelations(q("feline ~cat ~animal"), relations))).toBe(
      "feline ~cat ~animal"
    );
  });
});

/** A corpus with known tags and numbers, standing in for a Source's database. */
const VOCAB = [
  "cat",
  "dog",
  "bird",
  "moss",
  "sky",
  "blue_eyes",
  "blue_hair",
  "long_hair",
  "scenery",
  "night",
];

function corpus(size: number): MatchablePost[] {
  let state = 12345;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  return Array.from({ length: size }, (_, index) => ({
    id: 10_000 - index,
    tags: VOCAB.filter(() => next() < 0.3),
    score: Math.floor(next() * 200) - 20,
    favs: next() < 0.1 ? null : Math.floor(next() * 120),
    width: 500 + Math.floor(next() * 3500),
    height: 500 + Math.floor(next() * 3500),
    rating: (["g", "s", "q", "e"] as const)[Math.floor(next() * 4)] ?? "g",
  }));
}

const posts = corpus(600);

/** The terms the Source counts against its tag limit. */
function counted(upstream: readonly Term[], caps: QueryCapabilities): number {
  return upstream.filter((term) => {
    const key = term.kind === "numeric" || term.kind === "set" ? term.key : null;
    return term.kind !== "order" && !(key !== null && caps.freeMetatags.includes(key));
  }).length;
}

/** A Source that evaluates exactly the terms it is sent, refuses more than its tag limit, and keeps feed order. */
function source(upstream: readonly Term[], caps: QueryCapabilities): MatchablePost[] {
  if (caps.tagLimit !== null && counted(upstream, caps) > caps.tagLimit) {
    throw new Error("the Source refused: too many tags");
  }

  return posts.filter((post) => matches(post, upstream));
}

const QUERIES = [
  "cat dog bird",
  "cat dog bird moss -sky",
  "cat -dog -bird -moss",
  "~cat ~dog ~bird moss",
  "scenery ~blue_eyes ~blue_hair night",
  "blue_* night scenery",
  "cat score:>50 width:>=2000 height:<3000",
  "cat dog score:10..90 favs:>5 rating:g,s",
  "-cat -dog score:>100 id:..9500",
  "rating:g cat sky night",
  "scenery -rating:e moss sky",
  "~cat ~dog -bird score:>0 favs:>=10 width:1000..2000",
  "*_hair cat dog",
  "cat dog bird moss sky night scenery",
];

/** The plan the Query gets with no limit at all: what goes local there is all a limit may leave local. */
const unlimited = (text: string, caps: QueryCapabilities) =>
  plan(text, { ...caps, tagLimit: null });

/**
 * Where the Source enforces its own limit, the limit never moves a term local: the plan is the unlimited one,
 * flagged when the Source will count more than `tagLimit`. Returns false when the Source would refuse it.
 */
function expectSentWhole(text: string, caps: QueryCapabilities, result: Plan): boolean {
  expect(result.local).toEqual(unlimited(text, caps).local);
  expect(result.overLimit).toBe(counted(result.upstream, caps) > (caps.tagLimit ?? Infinity));

  return !result.overLimit;
}

const MODES = [
  { name: "Danbooru, which enforces its own limit", caps: danbooruQuery },
  { name: "a guessed limit, which overflows here", caps: guessed },
];

for (const { name, caps } of MODES) {
  describe(`local filtering plus upstream equals the full query: ${name}`, () => {
    for (const text of QUERIES) {
      it(text, () => {
        const result = plan(text, caps);

        if (caps.overLimit === "source" && !expectSentWhole(text, caps, result)) {
          return;
        }

        const full = posts.filter((post) => matches(post, normalize(q(text))));
        const viaPlan = source(result.upstream, caps).filter((post) => matches(post, result.local));

        expect(viaPlan.map((post) => post.id)).toEqual(full.map((post) => post.id));
        expect(full.length).toBeGreaterThan(0);

        // Every term is placed exactly once, in the order written.
        expect(
          [...result.upstream, ...result.local].map((t) => serialize({ terms: [t] })).toSorted()
        ).toEqual(
          normalize(q(text))
            .map((t) => serialize({ terms: [t] }))
            .toSorted()
        );
        // The text sent upstream reads back as the upstream terms, so the translation lost nothing.
        expect(
          parse(result.upstreamText).query.terms.filter((term) => term.kind !== "order")
        ).toEqual(result.upstream.filter((term) => term.kind !== "order"));
        expect(result.local.every(canDecideLocally)).toBe(true);
      });
    }

    it("holds for generated queries too, under tighter and looser limits", () => {
      const limits = [1, 2, 3, null];
      const pieces = [
        "cat",
        "dog",
        "-bird",
        "-moss",
        "~sky",
        "~night",
        "score:>30",
        "width:>1500",
        "rating:g,s",
        "blue_*",
        "favs:>=20",
        "-scenery",
      ];
      let state = 99;
      const next = () => {
        state = (Math.imul(state, 1103515245) + 12345) >>> 0;
        return state / 4294967296;
      };

      for (let round = 0; round < 300; round++) {
        const text = pieces.filter(() => next() < 0.4).join(" ");
        const tagLimit = limits[Math.floor(next() * limits.length)] ?? null;
        const limited: QueryCapabilities = { ...caps, tagLimit };
        const result = compile(q(text), limited);

        if (!result.ok) {
          throw new Error(`${text} with limit ${tagLimit}: ${JSON.stringify(result.error)}`);
        }

        if (caps.overLimit === "source" && !expectSentWhole(text, limited, result.plan)) {
          continue;
        }

        const full = posts.filter((post) => matches(post, normalize(q(text))));
        const viaPlan = source(result.plan.upstream, limited).filter((post) =>
          matches(post, result.plan.local)
        );

        expect({ text, tagLimit, ids: viaPlan.map((post) => post.id) }).toEqual({
          text,
          tagLimit,
          ids: full.map((post) => post.id),
        });
      }
    });
  });
}

describe("rating spellings of a Source", () => {
  const names: QueryCapabilities = {
    ...danbooruQuery,
    tagLimit: null,
    freeMetatags: [],
    rating: {
      values: { g: "general", s: "sensitive", q: "questionable", e: "explicit" },
      list: false,
    },
  };
  const upstream = (text: string, caps = names) => plan(text, caps).upstreamText;

  it("spells a single rating in the Source's word", () => {
    expect(upstream("cat rating:q")).toBe("cat rating:questionable");
    expect(upstream("cat -rating:e")).toBe("cat -rating:explicit");
  });

  it("sends a required set as exclusions of the other ratings when the Source has no list syntax", () => {
    expect(upstream("rating:g,s")).toBe("-rating:questionable -rating:explicit");
  });

  it("sends an excluded set as one exclusion each, and a full set as nothing", () => {
    expect(upstream("-rating:q,e")).toBe("-rating:questionable -rating:explicit");
    expect(plan("rating:g,s,q,e", names).upstreamText).toBe("");
  });

  it("charges every exclusion against the tag limit", () => {
    const assumed: QueryCapabilities = { ...names, tagLimit: 2, overLimit: "local" };

    expect(plan("cat rating:g,s", assumed).upstreamText).toBe("cat");
    expect(plan("cat rating:g,s", { ...names, tagLimit: 3 }).upstreamText).toBe(
      "cat -rating:questionable -rating:explicit"
    );
    expect(serialize({ terms: plan("cat rating:g,s", assumed).local })).toBe("rating:g,s");
    // Where the Source decides, the exclusions are sent and counted toward the limit it will apply.
    expect(plan("cat rating:g,s", { ...names, tagLimit: 2 })).toMatchObject({
      upstreamText: "cat -rating:questionable -rating:explicit",
      overLimit: true,
    });
  });

  it("decides a rating the Source lacks here, and never sends it", () => {
    const noGeneral = { ...names, rating: { values: { s: "s", q: "q", e: "e" }, list: false } };
    const result = plan("cat rating:g", noGeneral);

    expect(result.upstreamText).toBe("cat");
    expect(serialize({ terms: result.local })).toBe("rating:g");
    expect(upstream("cat -rating:g", noGeneral)).toBe("cat");
  });

  it("keeps ~ ratings local, and uses the Source's order prefix and ~ wildcard rule", () => {
    expect(serialize({ terms: plan("~rating:s ~cat dog", names).local })).toBe("~rating:s ~cat");
    expect(
      upstream("order:score", {
        ...names,
        orderPrefix: "sort:",
        orders: { score: { desc: "score:desc" } },
      })
    ).toBe("sort:score:desc");
    expect(upstream("~cat* ~dog", { ...names, orWildcards: false })).toBe("");
  });
});
