import { type Post, type TasteTag, postSchema } from "@unibooru/schemas";
import { describe, expect, it } from "vitest";

import { armOf, rankedFor } from "./taste.service";
import { buildModel, DEFAULT_CONFIG, rank, type Baselines, type Rated } from "./taste-model";

const tag = (name: string, category: TasteTag["category"] = "general"): TasteTag => ({
  name,
  category,
});

const rated = (postId: string, tags: TasteTag[]): Rated => ({
  postId,
  favorite: 1,
  vote: 1,
  quality: false,
  at: null,
  tags,
});

const rendition = { url: "https://example.test/a.jpg", width: 100, height: 100 };

const post = (id: string, tags: TasteTag[]): Post =>
  postSchema.parse({
    id: `danbooru:${id}`,
    source: "danbooru",
    sourceId: id,
    rating: "g",
    createdAt: "2026-01-01T00:00:00.000Z",
    score: 10,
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

const seeds = Array.from({ length: 400 }, (_, index) => `seed-${index}`);

describe("armOf", () => {
  it("gives every feed the context arm when the control share is 0", () => {
    expect(new Set(seeds.map((seed) => armOf(seed, 0)))).toEqual(new Set(["context"]));
  });

  it("gives every feed the control arm when the control share is 1", () => {
    expect(new Set(seeds.map((seed) => armOf(seed, 1)))).toEqual(new Set(["control"]));
  });

  it("splits feeds about in half at a share of 0.5, and keeps a seed on its arm", () => {
    const control = seeds.filter((seed) => armOf(seed, 0.5) === "control").length;

    expect(control).toBeGreaterThan(150);
    expect(control).toBeLessThan(250);
    expect(seeds.map((seed) => armOf(seed, 0.5))).toEqual(seeds.map((seed) => armOf(seed, 0.5)));
  });
});

describe("rankedFor", () => {
  const kobeni = tag("kobeni", "character");
  const baselines: Baselines = new Map([
    [
      "kobeni",
      {
        posts: 100,
        share: new Map([
          ["indoors", 0.6],
          ["outdoors", 0.1],
        ]),
      },
    ],
  ]);
  const likes = Array.from({ length: 10 }, (_, index) =>
    rated(`k${index}`, [kobeni, ...(index < 8 ? [tag("outdoors")] : [])])
  );
  const model = buildModel(likes, { baselines, config: DEFAULT_CONFIG });
  const candidates = [
    { post: post("1", [kobeni, tag("indoors")]), explore: false },
    { post: post("2", [kobeni]), explore: false },
    { post: post("3", [kobeni, tag("outdoors")]), explore: false },
  ];
  const order = (arm: Parameters<typeof rankedFor>[1]) =>
    rank(rankedFor(model, arm), candidates).map((item) => item.post.id);

  it("ranks the control arm as the model with the context term off", () => {
    const off = { ...model, config: { ...model.config, contextWeight: 0 } };

    expect(model.contexts.size).toBeGreaterThan(0);
    expect(order("control")).toEqual(rank(off, candidates).map((item) => item.post.id));
  });

  it("lets the context term change the order in the context arm", () => {
    expect(order("context")).not.toEqual(order("control"));
  });
});
