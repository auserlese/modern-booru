import { type Post, type TasteTag, postSchema } from "@unibooru/schemas";
import { describe, expect, it } from "vitest";

import {
  pickCovers,
  withCatalogCategories,
  buildModel,
  contextPairs,
  decayOf,
  DEFAULT_CONFIG,
  pairKey,
  planQueries,
  rank,
  rarityOf,
  scorePost,
  insightsOf,
  leaders,
  shapeOf,
  summarize,
  weightOf,
  withRarity,
  type Baselines,
  type Rated,
  type TasteConfig,
  type Skipped,
} from "./taste-model";

const tag = (name: string, category: TasteTag["category"] = "general"): TasteTag => ({
  name,
  category,
});

const EXPLORE_EVERY = DEFAULT_CONFIG.exploreEvery;

/** A rating by its net weight: 3 is a Favorite and an up Vote, 2 a Favorite, 1 an up Vote, -1 a down Vote. */
const rated = (
  postId: string,
  weight: number,
  tags: TasteTag[],
  at: Date | null = null
): Rated => ({
  postId,
  favorite: weight === 3 || weight === 2 ? 1 : 0,
  vote: weight === 3 || weight === 1 ? 1 : weight < 0 ? -1 : 0,
  quality: false,
  at,
  tags,
});

let counter = 0;

const rendition = { url: "https://example.test/a.jpg", width: 100, height: 100 };

const post = (tags: TasteTag[], score = 10): Post => {
  counter += 1;

  return postSchema.parse({
    id: `danbooru:${counter}`,
    source: "danbooru",
    sourceId: String(counter),
    rating: "g",
    createdAt: "2026-01-01T00:00:00.000Z",
    score,
    favCount: null,
    width: 100,
    height: 100,
    kind: "image",
    tags: tags.map((t) => ({ ...t, postCount: null })),
    originUrl: null,
    pageUrl: "https://example.test/posts/1",
    duration: null,
    video: null,
    blacklistedBy: null,
    renditions: {
      thumb: [rendition],
      display: [rendition],
      displayAvif: null,
      poster: null,
      placeholder: rendition,
    },
  });
};

describe("weightOf", () => {
  it("adds a Favorite and a Vote, and a down Vote is the mildest rating", () => {
    expect(weightOf({ favorite: 1, vote: 1, quality: false })).toBe(3);
    expect(weightOf({ favorite: 0, vote: -1, quality: false })).toBe(-1);
    expect(weightOf({ favorite: 1, vote: -1, quality: false })).toBe(1);
    expect(weightOf({ favorite: 0, vote: 0, quality: false })).toBe(0);
  });

  it("counts a down Vote for low quality as nothing, and keeps the Favorite beside it", () => {
    expect(weightOf({ favorite: 0, vote: -1, quality: true })).toBe(0);
    expect(weightOf({ favorite: 1, vote: -1, quality: true })).toBe(2);
  });
});

describe("decayOf", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

  it("halves every half-life and never goes under the floor", () => {
    expect(decayOf(daysAgo(0), now)).toBeCloseTo(1);
    expect(decayOf(daysAgo(180), now)).toBeCloseTo(0.5);
    expect(decayOf(daysAgo(360), now)).toBeCloseTo(0.25);
    expect(decayOf(daysAgo(3000), now)).toBe(DEFAULT_CONFIG.decayFloor);
  });

  it("does nothing when ratings never age or have no date", () => {
    expect(decayOf(daysAgo(900), now, { ...DEFAULT_CONFIG, halfLifeDays: null })).toBe(1);
    expect(decayOf(null, now)).toBe(1);
  });
});

describe("buildModel", () => {
  it("counts liked and disliked Posts and ignores meta and generic tags", () => {
    const model = buildModel([
      rated("a", 3, [tag("alice", "artist"), tag("1girl"), tag("highres", "meta")]),
      rated("b", -2, [tag("bob", "artist")]),
    ]);

    expect(model.liked).toBe(1);
    expect(model.disliked).toBe(1);
    expect(model.affinities.has("1girl")).toBe(false);
    expect(model.affinities.has("highres")).toBe(false);
    expect(model.affinities.get("alice")?.affinity).toBeGreaterThan(0);
    expect(model.affinities.get("bob")?.affinity).toBeLessThan(0);
  });

  it("trusts a tag on many liked Posts more than one on a single Post", () => {
    const model = buildModel([
      rated("1", 3, [tag("often")]),
      rated("2", 3, [tag("often")]),
      rated("3", 3, [tag("often")]),
      rated("4", 3, [tag("once")]),
    ]);

    expect(model.affinities.get("often")?.affinity ?? 0).toBeGreaterThan(
      model.affinities.get("once")?.affinity ?? 1
    );
  });

  it("puts a tag that is liked and disliked equally near neutral, a little on the liked side", () => {
    const model = buildModel([rated("1", 1, [tag("mixed")]), rated("2", -1, [tag("mixed")])]);

    const affinity = model.affinities.get("mixed")?.affinity ?? 1;

    expect(affinity).toBeGreaterThanOrEqual(0);
    expect(affinity).toBeLessThan(0.05);
  });
});

describe("scorePost", () => {
  const model = buildModel([
    rated("1", 3, [tag("alice", "artist"), tag("tea")]),
    rated("2", 3, [tag("alice", "artist"), tag("cake")]),
    rated("3", -1, [tag("gore")]),
    rated("4", -1, [tag("gore")]),
  ]);

  it("scores a liked artist above an unknown one and names why", () => {
    const fit = scorePost(model, post([tag("alice", "artist")]));
    const stranger = scorePost(model, post([tag("zed", "artist")]));

    expect(fit.score).toBeGreaterThan(stranger.score);
    expect(fit.because).toEqual(["alice"]);
    expect(stranger.score).toBe(0);
  });

  it("scores a disliked tag below zero", () => {
    expect(scorePost(model, post([tag("gore")])).score).toBeLessThan(0);
  });

  it("vetoes a Post by an artist the Account keeps downvoting", () => {
    const hated = buildModel(
      ["1", "2", "3", "4", "5"].map((id) => rated(id, -1, [tag("eve", "artist")]))
    );

    expect(scorePost(hated, post([tag("eve", "artist"), tag("tea")])).vetoed).toBe(true);
  });
});

describe("rank", () => {
  const model = buildModel([
    rated("1", 3, [tag("alice", "artist")]),
    rated("2", 3, [tag("alice", "artist")]),
    rated("3", 3, [tag("bob", "artist")]),
    rated("4", -2, [tag("gore")]),
    rated("5", -2, [tag("gore")]),
  ]);

  it("drops disliked and unknown Posts, and a duplicate once", () => {
    const keep = post([tag("alice", "artist")]);
    const out = rank(model, [
      { post: keep, explore: false },
      { post: keep, explore: false },
      { post: post([tag("gore")]), explore: false },
      { post: post([tag("zed", "artist")]), explore: false },
    ]);

    expect(out.map((r) => r.post.id)).toEqual([keep.id]);
  });

  it("keeps one artist from filling the page", () => {
    const alice = Array.from({ length: 4 }, () => post([tag("alice", "artist")], 100));
    const bob = post([tag("bob", "artist")], 0);
    const out = rank(
      model,
      [...alice, bob].map((p) => ({ post: p, explore: false }))
    );
    const artists = out.map((r) => r.post.tags[0]?.name);

    expect(artists.indexOf("bob")).toBeLessThan(artists.length - 1);
  });

  it("gives every tenth slot to an exploration pick that is not disliked", () => {
    const exploit = Array.from({ length: 14 }, (_, i) => ({
      post: post([tag(i % 2 ? "alice" : "bob", "artist")], 5 + i),
      explore: false,
    }));
    const fresh = post([tag("newtag")], 50);
    const bad = post([tag("gore")], 99);
    const out = rank(model, [
      ...exploit,
      { post: fresh, explore: true },
      { post: bad, explore: true },
    ]);

    expect(out[EXPLORE_EVERY - 1]?.post.id).toBe(fresh.id);
    expect(out[EXPLORE_EVERY - 1]?.explore).toBe(true);
    expect(out.some((r) => r.post.id === bad.id)).toBe(false);
  });
});

const vetoedAfter = (downVotes: number) =>
  scorePost(
    buildModel(
      Array.from({ length: downVotes }, (_, i) => rated(String(i), -1, [tag("eve", "artist")]))
    ),
    post([tag("eve", "artist")])
  ).vetoed;

describe("buildModel over time and reasons", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  const old = new Date("2025-06-01T00:00:00Z");

  it("trusts a recent like over an old one for the same tag", () => {
    const recent = buildModel([rated("1", 3, [tag("fresh")], now)], { now });
    const aged = buildModel([rated("1", 3, [tag("fresh")], old)], { now });

    expect(recent.affinities.get("fresh")?.affinity ?? 0).toBeGreaterThan(
      aged.affinities.get("fresh")?.affinity ?? 1
    );
  });

  it("learns nothing from a down Vote for low quality", () => {
    const model = buildModel([
      rated("1", 3, [tag("alice", "artist")]),
      { ...rated("2", -2, [tag("alice", "artist")]), quality: true },
    ]);

    expect(model.disliked).toBe(0);
    expect(model.affinities.get("alice")?.posts).toBe(1);
  });

  it("needs five down Votes on an artist nobody liked to veto, not four", () => {
    expect(vetoedAfter(4)).toBe(false);
    expect(vetoedAfter(5)).toBe(true);
  });

  it("does not veto a liked artist over a few bad images", () => {
    const history = [
      ...Array.from({ length: 12 }, (_, i) =>
        rated(`up${i}`, 3, [tag("alice", "artist"), tag(`theme${i}`)])
      ),
      ...Array.from({ length: 5 }, (_, i) =>
        rated(`down${i}`, -1, [tag("alice", "artist"), tag("gore")])
      ),
    ];
    const model = buildModel(history);
    const alice = scorePost(model, post([tag("alice", "artist")]));

    expect(alice.vetoed).toBe(false);
    expect(alice.score).toBeGreaterThan(0);
    expect(model.affinities.get("gore")?.affinity ?? 0).toBeLessThan(-0.1);
  });

  it("blames the unexplained tag of a disliked Post more than the liked one", () => {
    const model = buildModel([
      ...Array.from({ length: 8 }, (_, i) => rated(`up${i}`, 3, [tag("alice", "artist")])),
      ...Array.from({ length: 3 }, (_, i) =>
        rated(`down${i}`, -1, [tag("alice", "artist"), tag("gore")])
      ),
    ]);

    expect(model.affinities.get("alice")?.affinity ?? 0).toBeGreaterThan(0);
    expect(model.affinities.get("gore")?.affinity ?? 0).toBeLessThan(-0.1);
  });
});

describe("rarity", () => {
  it("is 1 for a handful of Posts and falls toward the floor for a tag on a large share of the Source", () => {
    expect(rarityOf(1)).toBe(1);
    expect(rarityOf(50)).toBeGreaterThan(rarityOf(5000));
    expect(rarityOf(5000)).toBeGreaterThan(rarityOf(2_000_000));
    expect(rarityOf(9_000_000)).toBeGreaterThanOrEqual(0.15);
  });

  it("makes a rare tag count for more than a common one, and leaves tags without a count alone", () => {
    const base = buildModel([
      rated("1", 3, [tag("rare_tag"), tag("common_tag"), tag("unknown_tag")]),
      rated("2", 3, [tag("rare_tag"), tag("common_tag"), tag("unknown_tag")]),
    ]);
    const model = withRarity(base, { rare_tag: 40, common_tag: 3_000_000 });
    const score = (name: string) => scorePost(model, post([tag(name)])).score;

    expect(score("rare_tag")).toBeGreaterThan(score("common_tag"));
    expect(score("unknown_tag")).toBeGreaterThan(score("common_tag"));
    expect(model.rarity.has("unknown_tag")).toBe(false);
  });
});

const seeded = (seed: number) => {
  let state = seed;

  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
};

const words = (q: string) => q.split(" ");

describe("planQueries", () => {
  const model = buildModel([
    rated("1", 3, [tag("alice", "artist"), tag("miku", "character"), tag("scenery")]),
    rated("2", 3, [tag("alice", "artist"), tag("cake")]),
    rated("3", 3, [tag("rare_one", "copyright")]),
    rated("4", -2, [tag("gore")]),
  ]);

  it("asks a single tag when the Source allows one, never a disliked tag", () => {
    const queries = planQueries(model, 1, seeded(7));

    expect(queries.length).toBeGreaterThan(0);
    expect(queries.every((q) => words(q.q).length === 1)).toBe(true);
    expect(queries.some((q) => q.q.includes("gore"))).toBe(false);
  });

  it("uses the room it has: several tags of one liked Post per search", () => {
    const queries = planQueries(model, 4, seeded(7));
    const combined = queries.filter((q) => !q.explore && words(q.q).length > 1);

    expect(combined.length).toBeGreaterThan(0);

    for (const { q } of combined) {
      const together = [["alice", "miku", "scenery"], ["alice", "cake"], ["rare_one"]].some(
        (liked) => words(q).every((tagName) => liked.includes(tagName))
      );

      expect(together).toBe(true);
    }
  });

  it("never asks for more tags than the limit", () => {
    for (const limit of [1, 2, 3]) {
      expect(
        planQueries(model, limit, seeded(limit)).every((q) => words(q.q).length <= limit)
      ).toBe(true);
    }
  });

  it("is repeatable for the same random stream", () => {
    expect(planQueries(model, 3, seeded(1))).toEqual(planQueries(model, 3, seeded(1)));
  });

  it("plans nothing for an empty model", () => {
    expect(planQueries(buildModel([]), 4, Math.random)).toEqual([]);
  });
});

describe("summarize", () => {
  it("lists the strongest likes and dislikes", () => {
    const model = buildModel([
      rated("1", 3, [tag("alice", "artist")]),
      rated("2", -2, [tag("gore")]),
    ]);
    const { likes, dislikes } = summarize(model, 5);

    expect(likes.map((a) => a.name)).toEqual(["alice"]);
    expect(dislikes.map((a) => a.name)).toEqual(["gore"]);
  });
});

const tagsOf = (theme: string, i: number): TasteTag[] => [
  tag(`char_${theme}`, "character"),
  tag(`series_${theme}`, "copyright"),
  tag(`g1_${theme}`),
  tag(`g2_${theme}`),
  tag(`artist_${theme}_${i % 8}`, "artist"),
];

describe("a new theme after a long history", () => {
  const themes = ["A", "B", "C", "D", "E", "X"];
  const day = 86_400_000;
  const now = new Date();

  it("does not take over the page after three likes", () => {
    const history: Rated[] = [];

    for (const theme of themes.slice(0, 5)) {
      for (let i = 0; i < 40; i += 1) {
        history.push(
          rated(
            `${theme}${i}`,
            i % 2 === 0 ? 3 : 1,
            tagsOf(theme, i),
            new Date(+now - (30 + i * 5) * day)
          )
        );
      }
    }

    for (let i = 0; i < 3; i += 1) {
      history.push(rated(`X${i}`, 3, tagsOf("X", i), now));
    }

    const byId = new Map<string, string>();
    const candidates = themes.flatMap((theme) =>
      Array.from({ length: 30 }, (_, i) => {
        const candidate = post(tagsOf(theme, 100 + i));

        byId.set(candidate.id, theme);

        return { post: candidate, explore: false };
      })
    );
    const page = rank(buildModel(history, { now }), candidates).slice(0, 50);
    const fromX = page.filter((entry) => byId.get(entry.post.id) === "X").length;

    expect(fromX).toBeGreaterThan(0);
    expect(fromX).toBeLessThanOrEqual(12);
  });
});

describe("tag pairs", () => {
  // `cat` and `rain` are each liked only when seen together; alone each is liked and disliked equally.
  const together = Array.from({ length: 6 }, (_, i) =>
    rated(`both${i}`, 3, [tag("cat"), tag("rain"), tag(`x${i}`)])
  );
  const apart = [
    ...Array.from({ length: 5 }, (_, i) => rated(`cat${i}`, -1, [tag("cat"), tag(`y${i}`)])),
    ...Array.from({ length: 5 }, (_, i) => rated(`rain${i}`, -1, [tag("rain"), tag(`z${i}`)])),
  ];
  const model = buildModel([...together, ...apart]);

  it("learns a combination liked beyond its two tags", () => {
    expect(model.pairs.get(pairKey("cat", "rain"))?.strength ?? 0).toBeGreaterThan(0.1);
  });

  it("scores the combination above either tag alone", () => {
    const both = scorePost(model, post([tag("cat"), tag("rain")])).score;
    const one = scorePost(model, post([tag("cat"), tag("other")])).score;

    expect(both).toBeGreaterThan(one);
  });

  it("learns nothing from a pair seen on fewer than three Posts", () => {
    const few = buildModel(together.slice(0, 2));

    expect(few.pairs.size).toBe(0);
  });

  it("searches for a liked pair together", () => {
    const seen = new Set<string>();

    for (let seed = 0; seed < 40; seed += 1) {
      let state = seed + 1;
      const random = () => {
        state = (state * 16_807) % 2_147_483_647;

        return state / 2_147_483_647;
      };

      for (const query of planQueries(model, 2, random)) {
        seen.add(query.q);
      }
    }

    expect([...seen].some((q) => q === "cat rain" || q === "rain cat")).toBe(true);
  });
});

describe("tag pairs from plain likes", () => {
  const history = [
    ...Array.from({ length: 6 }, (_, i) => rated(`ab${i}`, 3, [tag("a"), tag("b"), tag(`p${i}`)])),
    ...Array.from({ length: 6 }, (_, i) => rated(`a${i}`, 3, [tag("a"), tag(`q${i}`)])),
    ...Array.from({ length: 6 }, (_, i) => rated(`b${i}`, 3, [tag("b"), tag(`r${i}`)])),
  ];

  it("rewards a combination liked often even when each of its tags is liked already", () => {
    const model = buildModel(history);
    const both = scorePost(model, post([tag("a"), tag("b")])).score;
    const apart =
      scorePost(model, post([tag("a"), tag("z")])).score +
      scorePost(model, post([tag("b"), tag("z")])).score;

    expect(model.pairs.get(pairKey("a", "b"))?.strength ?? 0).toBeGreaterThan(0.1);
    expect(both).toBeGreaterThan(apart / 2);
  });

  it("counts a combination of rare tags for more than one of common tags", () => {
    const base = buildModel(history);
    const common = withRarity(base, { a: 5_000_000, b: 5_000_000 });
    const rare = withRarity(base, { a: 500, b: 500 });
    const candidate = post([tag("a"), tag("b")]);

    expect(scorePost(rare, candidate).score).toBeGreaterThan(scorePost(common, candidate).score);
  });
});

describe("leaders and signature pairs", () => {
  it("ranks liked tags within each category and skips the disliked", () => {
    const model = buildModel([
      rated("1", 3, [tag("alice", "artist"), tag("rem", "character"), tag("rezero", "copyright")]),
      rated("2", 3, [tag("alice", "artist"), tag("rem", "character"), tag("rezero", "copyright")]),
      rated("3", -2, [tag("bob", "artist")]),
    ]);
    const top = leaders(model, 3);

    expect(top.artist.map((a) => a.name)).toEqual(["alice"]);
    expect(top.character.map((a) => a.name)).toEqual(["rem"]);
    expect(top.copyright.map((a) => a.name)).toEqual(["rezero"]);
  });

  it("reads a tag the Source typed on some Posts and not on others by its typed category", () => {
    const model = buildModel([
      rated("1", 3, [tag("shigure_(azur_lane)", "general")]),
      rated("2", 3, [tag("shigure_(azur_lane)", "character")]),
      rated("3", 3, [tag("shigure_(azur_lane)", "character")]),
    ]);
    const top = leaders(model, 3);

    expect(top.character.map((a) => a.name)).toEqual(["shigure_(azur_lane)"]);
    expect(top.general.map((a) => a.name)).toEqual([]);
  });

  it("lists voice actors apart from the artists", () => {
    const model = buildModel([
      rated("1", 3, [tag("alice", "artist"), tag("yuki_(voice_actor)", "artist")]),
      rated("2", 3, [tag("alice", "artist"), tag("yuki_(voice_actor)", "artist")]),
    ]);
    const top = leaders(model, 3);

    expect(top.artist.map((a) => a.name)).toEqual(["alice"]);
    expect(top.voiceActor.map((a) => a.name)).toEqual(["yuki_(voice_actor)"]);
  });
});

const at = (id: string, weight: number, tags: TasteTag[], when: Date): Rated => ({
  ...rated(id, weight, tags),
  at: when,
});

describe("insights and shape", () => {
  const now = new Date("2026-12-01T00:00:00Z");
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

  it("finds tags liked more lately than over the whole history", () => {
    const history = [
      ...[1, 2, 3, 4].map((i) =>
        at(`o${i}`, 3, [tag("old_series", "copyright")], daysAgo(200 + i))
      ),
      ...[1, 2, 3].map((i) => at(`n${i}`, 3, [tag("new_series", "copyright")], daysAgo(i))),
    ];
    const insights = insightsOf(history, { now });

    expect(insights.rising.map((a) => a.name)).toEqual(["new_series"]);
    expect(insights.recentLiked).toBe(3);
    expect(insights.favorites).toBe(7);
  });

  it("splits liking across categories", () => {
    const model = buildModel([rated("1", 3, [tag("alice", "artist"), tag("rem", "character")])]);
    const { mix, focus } = shapeOf(model);

    expect(mix.artist + mix.character + mix.copyright + mix.general).toBeCloseTo(1);
    expect(mix.copyright).toBe(0);
    expect(focus).toBeCloseTo(1);
  });
});

describe("pickCovers", () => {
  const posts = [
    { id: "p3", tags: new Set(["rem", "rezero"]) },
    { id: "p2", tags: new Set(["rem", "maid"]) },
    { id: "p1", tags: new Set(["ram"]) },
  ];

  it("lists the Favorites that carry every tag, newest first", () => {
    expect(pickCovers([{ key: "rem|maid", tags: ["rem", "maid"] }], posts)).toEqual({
      "rem|maid": ["p2"],
    });
    expect(pickCovers([{ key: "rem", tags: ["rem"] }], posts)).toEqual({ rem: ["p3", "p2"] });
  });

  it("does not make one Post the picture of two names when another carries the second", () => {
    const covers = pickCovers(
      [
        { key: "rezero", tags: ["rezero"] },
        { key: "rem", tags: ["rem"] },
      ],
      posts
    );

    expect(covers.rezero).toEqual(["p3"]);
    expect(covers.rem).toEqual(["p2", "p3"]);
  });

  it("caps the list, and skips a name no Favorite carries", () => {
    expect(
      pickCovers(
        [
          { key: "rem", tags: ["rem"] },
          { key: "emilia", tags: ["emilia"] },
        ],
        posts,
        1
      )
    ).toEqual({ rem: ["p3"] });
  });
});

describe("withCatalogCategories", () => {
  const sample = [
    rated("1", 3, [
      tag("shigure_(azur_lane)", "general"),
      tag("maid", "general"),
      tag("unknown_tag", "character"),
    ]),
  ];

  it("gives a tag the category the catalog states", () => {
    const [first] = withCatalogCategories(sample, { "shigure_(azur_lane)": "character" });

    expect(first?.tags.find((t) => t.name === "shigure_(azur_lane)")?.category).toBe("character");
  });

  it("keeps the Post's category for a tag the catalog does not know or only calls general", () => {
    const [first] = withCatalogCategories(sample, { maid: "general" });

    expect(first?.tags.find((t) => t.name === "maid")?.category).toBe("general");
    expect(first?.tags.find((t) => t.name === "unknown_tag")?.category).toBe("character");
  });
});

const off: TasteConfig = {
  ...DEFAULT_CONFIG,
  contextWeight: 0,
  skipWeight: 0,
};

const kobeni = tag("kobeni", "character");

/** A character's baseline: 100 Posts, `hairclip` on all, `indoors` on 60, `outdoors` on 10, `ponytail` on 40. */
const baselines: Baselines = new Map([
  [
    "kobeni",
    {
      posts: 100,
      share: new Map([
        ["hairclip", 1],
        ["indoors", 0.6],
        ["outdoors", 0.1],
        ["ponytail", 0.4],
        ["extra", 0.5],
      ]),
    },
  ],
]);

/** Ten liked Kobeni Posts: all with the hairclip, eight outdoors, none indoors, `extra` on every second one. */
const kobeniLikes = Array.from({ length: 10 }, (_, i) =>
  rated(`k${i}`, 3, [
    kobeni,
    tag("hairclip"),
    ...(i < 8 ? [tag("outdoors")] : []),
    ...(i % 2 === 0 ? [tag("extra")] : []),
  ])
);

const withContext = (config: Partial<TasteConfig> = {}) =>
  buildModel(kobeniLikes, { baselines, config: { ...DEFAULT_CONFIG, ...config } });

describe("contexts", () => {
  it("learns no design from a tag on every Post of the character", () => {
    const context = withContext().contexts.get("kobeni");

    expect(context?.present.get("hairclip")).toBeCloseTo(0, 1);
  });

  it("gives a design tag no credit beyond a tag liked on a few Posts", () => {
    const context = withContext().contexts.get("kobeni");

    expect(context?.present.get("hairclip") ?? 1).toBeLessThan(0.05);
    expect(context?.present.get("hairclip") ?? 1).toBeLessThan(
      (context?.present.get("outdoors") ?? 0) / 10
    );
  });

  it("rewards a tag liked far beyond its baseline, and ranks the Post that has it higher", () => {
    const model = withContext();
    const outdoors = scorePost(model, post([kobeni, tag("hairclip"), tag("outdoors")]));
    const plain = scorePost(model, post([kobeni, tag("hairclip")]));

    expect(model.contexts.get("kobeni")?.present.get("outdoors") ?? 0).toBeGreaterThan(0.5);
    expect(outdoors.score).toBeGreaterThan(plain.score);
  });

  it("lowers a context Post with a tag the baseline carries often and no liked Post has", () => {
    const model = withContext();
    const indoors = scorePost(model, post([kobeni, tag("hairclip"), tag("indoors")]));
    const plain = scorePost(model, post([kobeni, tag("hairclip")]));

    expect(model.contexts.get("kobeni")?.present.get("indoors") ?? 0).toBeLessThan(0);
    expect(indoors.score).toBeLessThan(plain.score);
  });

  it("makes no context from too few liked Posts or too small a baseline", () => {
    expect(buildModel(kobeniLikes.slice(0, 4), { baselines }).contexts.size).toBe(0);

    const small: Baselines = new Map([["kobeni", { posts: 19, share: new Map() }]]);

    expect(buildModel(kobeniLikes, { baselines: small }).contexts.size).toBe(0);
    expect(buildModel(kobeniLikes).contexts.size).toBe(0);
  });

  it("scores a Post of a character by the character liked on most Posts, else its copyright", () => {
    const model = withContext();
    const own = post([kobeni, tag("outdoors")]);
    const other = post([tag("someone_else", "character"), tag("outdoors")]);

    expect(scorePost(model, own).score).toBeGreaterThan(scorePost(model, other).score);
  });
});

describe("skipped Posts", () => {
  const history = [rated("1", 3, [tag("alice", "artist")])];
  const skipped: Skipped[] = Array.from({ length: 30 }, (_, i) => ({
    postId: `s${i}`,
    at: null,
    tags: [tag("bored", "artist"), tag("dull")],
  }));

  it("lowers the tags only on skipped Posts and never vetoes", () => {
    const model = buildModel(history, { skipped, config: { ...DEFAULT_CONFIG, skipWeight: -0.5 } });
    const bored = model.affinities.get("bored");

    expect(bored?.affinity ?? 0).toBeLessThan(0);
    expect(model.affinities.get("dull")?.affinity ?? 0).toBeLessThan(0);
    expect(model.liked).toBe(1);
    expect(model.disliked).toBe(0);
    expect(model.seeds).toHaveLength(1);
    expect(scorePost(model, post([tag("bored", "artist")])).vetoed).toBe(false);
  });

  it("changes nothing with a weight of 0", () => {
    const plain = buildModel(history);
    const same = buildModel(history, { skipped });

    expect([...same.affinities]).toEqual([...plain.affinities]);
  });
});

describe("equivalence with the context term and skipped Posts off", () => {
  const history = [
    ...kobeniLikes,
    rated("d1", -1, [tag("gore"), kobeni]),
    ...Array.from({ length: 4 }, (_, i) => rated(`a${i}`, 3, [tag("alice", "artist"), tag("tea")])),
  ];
  const skipped: Skipped[] = [{ postId: "s", at: null, tags: [tag("boring"), kobeni] }];
  const control = buildModel(history, { config: off });
  const treated = buildModel(history, { config: off, baselines, skipped });
  const candidates = [
    post([kobeni, tag("outdoors"), tag("hairclip")]),
    post([kobeni, tag("indoors")]),
    post([tag("alice", "artist"), tag("tea")]),
    post([tag("gore")]),
  ];

  it("scores and learns the same", () => {
    expect([...treated.affinities]).toEqual([...control.affinities]);
    expect([...treated.pairs]).toEqual([...control.pairs]);
    expect(treated.seeds).toEqual(control.seeds);

    for (const candidate of candidates) {
      expect(scorePost(treated, candidate)).toEqual(scorePost(control, candidate));
    }
  });

  it("plans the same searches from the same random stream", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      for (const width of [1, 2, 4]) {
        expect(planQueries(treated, width, seeded(seed))).toEqual(
          planQueries(control, width, seeded(seed))
        );
      }
    }
  });
});

describe("planQueries with baselines", () => {
  it("does not depend on baselines", () => {
    const names = ["ann", "bea", "cy"];
    const likes = names.flatMap((name) =>
      Array.from({ length: 8 }, (_, i) =>
        rated(`${name}${i}`, 3, [
          tag(name, "character"),
          tag(`${name}_hat`),
          tag(`${name}_tea`),
          tag(`${name}_x${i % 3}`),
        ])
      )
    );
    const many: Baselines = new Map(
      names.map((name) => [
        name,
        {
          posts: 50,
          share: new Map([
            [`${name}_hat`, 0.2],
            [`${name}_tea`, 0.1],
          ]),
        },
      ])
    );
    const without = buildModel(likes);
    const withBaselines = buildModel(likes, { baselines: many });

    expect(withBaselines.contexts.size).toBe(3);

    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      for (const width of [1, 2, 4]) {
        expect(planQueries(withBaselines, width, seeded(seed))).toEqual(
          planQueries(without, width, seeded(seed))
        );
      }
    }
  });
});

describe("contextPairs", () => {
  it("lists the context with each tag liked beyond its baseline on at least two Posts", () => {
    const pairs = contextPairs(withContext(), 5);

    expect(pairs[0]).toEqual({ a: kobeni, b: tag("outdoors"), posts: 8 });
    expect(pairs.map((p) => p.b.name)).not.toContain("indoors");
    expect(pairs.map((p) => p.b.name)).not.toContain("hairclip");
    expect(contextPairs(withContext(), 1)).toHaveLength(1);
  });
});
