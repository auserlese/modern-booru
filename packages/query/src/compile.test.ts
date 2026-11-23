import { describe, expect, it } from "vitest";

import type { Query, Term } from "./ast";
import { compile, normalize } from "./compile";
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

  it("moves overflow required tags to local filtering, keeping the rarest upstream", () => {
    const counts = new Map([
      ["scenery", 900_000],
      ["moss", 5_000],
      ["highres", 6_000_000],
    ]);
    const result = plan("scenery moss highres", danbooruQuery, counts);

    expect(result.upstreamText).toBe("scenery moss");
    expect(result.local).toEqual(q("highres").terms);
  });

  it("without counts, keeps the first written tags upstream", () => {
    const result = plan("a b c d");

    expect(result.upstreamText).toBe("a b");
    expect(serialize({ terms: result.local })).toBe("c d");
  });

  it("sends exclusions local before it spends a slot on them", () => {
    const result = plan("cat dog -moss");

    expect(result.upstreamText).toBe("cat dog");
    expect(serialize({ terms: result.local })).toBe("-moss");
  });

  it("moves a whole ~ group together or not at all", () => {
    expect(plan("~cat ~dog").upstreamText).toBe("~cat ~dog");

    const result = plan("rare ~cat ~dog");

    expect(result.upstreamText).toBe("rare");
    expect(serialize({ terms: result.local })).toBe("~cat ~dog");
  });

  it("treats a lone ~ as required", () => {
    expect(plan("~cat").upstreamText).toBe("cat");
  });

  it("applies favs, width, height and id locally when the limit forces it", () => {
    const result = plan("a b favs:>5 width:>=1000");

    expect(result.upstreamText).toBe("a b");
    expect(serialize({ terms: result.local })).toBe("favs:>5 width:>=1000");
  });

  it("returns a typed error when the overflow can only be decided by the Source", () => {
    const result = compile(q("a comments:>2 comments:<9 pool:5"), danbooruQuery);

    expect(result).toMatchObject({
      ok: false,
      error: { kind: "unplaceable", reason: "tag_limit", limit: 2 },
    });
    expect(
      !result.ok && result.error.kind === "unplaceable" && serialize({ terms: result.error.terms })
    ).toBe("pool:5");
  });

  it("gives pinned metatags their slot before anything flexible", () => {
    expect(plan("a b pool:5").upstreamText).toBe("a pool:5");
    expect(plan("a b pool:5").local.length).toBe(1);
  });

  it("errors for an order the Source cannot do", () => {
    expect(compile(q("cat order:width"), danbooruQuery)).toMatchObject({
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

/** A Source that evaluates exactly the terms it is sent, refuses more than its tag limit, and keeps feed order. */
function source(upstream: readonly Term[], caps: QueryCapabilities): MatchablePost[] {
  const counted = upstream.filter((term) => {
    const key = term.kind === "numeric" || term.kind === "set" ? term.key : null;
    return term.kind !== "order" && !(key !== null && caps.freeMetatags.includes(key));
  });

  if (caps.tagLimit !== null && counted.length > caps.tagLimit) {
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

describe("local filtering plus upstream equals the full query", () => {
  const caps = danbooruQuery;

  for (const text of QUERIES) {
    it(text, () => {
      const result = plan(text);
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
      const limited: QueryCapabilities = { ...danbooruQuery, tagLimit };
      const result = compile(q(text), limited);

      if (!result.ok) {
        throw new Error(`${text} with limit ${tagLimit}: ${JSON.stringify(result.error)}`);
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
    const limited = { ...names, tagLimit: 2 };

    expect(plan("cat rating:g,s", limited).upstreamText).toBe("cat");
    expect(plan("cat rating:g,s", { ...names, tagLimit: 3 }).upstreamText).toBe(
      "cat -rating:questionable -rating:explicit"
    );
    expect(serialize({ terms: plan("cat rating:g,s", limited).local })).toBe("rating:g,s");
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
    expect(upstream("order:score", { ...names, orderPrefix: "sort:", orders: { score: { desc: "score:desc" } } })).toBe("sort:score:desc");
    expect(upstream("~cat* ~dog", { ...names, orWildcards: false })).toBe("");
  });
});
