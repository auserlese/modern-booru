// Compares today's For You model (the frozen copy in scripts/for-you-control) with the one in src/taste, offline.
// It reads the Account's ratings from the database and ranks held-out Posts among Posts fetched once from the
// Source's public API (cached under .scratch/for-you-context/eval-cache). A better number says the model finds liked
// Posts, not that the live feed feels better.
//
//   pnpm exec tsx --env-file=../../.env scripts/for-you-eval.ts [--source danbooru|e621] [--account <username>] [--variants a,b] [--half dev|test|all] [--refresh]
//
// Tuning looks at the dev half of held-out Posts only (stable hash of the post id); judge on the test half.
//
// Ranking pools: "newest" pools are the newest uploads, "random" pools (S1r, S2r) are order:random searches, so a
// model that only learned "new upload = bad" does not win on them. Every Post the feed served the Account, and every
// rated Post, is left out of every pool. S7 asks the question the feed asks: among Posts it served, are the liked first.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { availableParallelism } from "node:os";
import { parseArgs } from "node:util";
import { isMainThread, parentPort, Worker } from "node:worker_threads";

import { Pool } from "pg";
import { z } from "zod";
import type { Post, TagCategory } from "@unibooru/schemas";

import { BASELINE_SAMPLE, toBaseline, toStored } from "../src/taste/baselines";
import * as treat from "../src/taste/taste-model";
import * as control from "./for-you-control/taste-model";

type Rated = control.Rated;
type Tag = { name: string; category: TagCategory; postCount: null };
type Pooled = { id: string; score: number; tags: Tag[] };
type Half = "dev" | "test";
type HalfFilter = Half | "all";
type Counts = Readonly<Record<string, number>>;

const USER_AGENT = "unibooru-for-you-eval (offline model check)";
const ROOT = path.resolve(import.meta.dirname, "../../../.scratch/for-you-context");
const RARITY_TAGS = 200;
const CONTEXT_MIN_LIKED = 5;
const LOOKALIKE_TOP = 30;
const LOOKALIKE_SHARE = 0.6;
const BOOTSTRAP_RESAMPLES = 2000;
const BOOTSTRAP_SEED = 20_261_208;
const PLAN_WIDTH = 4;
const EQUIVALENCE_SEEDS = 20;
const COVERAGE_SEEDS = 50;
const TIMING_RUNS = 20;
const TRAIN_SHARE = 0.8;
const SERVED_FOLDS = 5;
const RANDOM_NEUTRAL_TARGET = 1000;
const RANDOM_NEUTRAL_MAX_REQUESTS = 8;

const tagSchema = z.object({ name: z.string(), category: z.enum(["artist", "character", "copyright", "meta", "general"]) });
const actionRow = z.object({
  post_id: z.string(),
  kind: z.enum(["favorite", "vote"]),
  value: z.number(),
  reason: z.string().nullable(),
  tags: z.array(tagSchema).nullable(),
  updated_at: z.date(),
});


/** What both models offer, so one wrapper serves the frozen control and the treatment. */
type View = {
  affinities: ReadonlyMap<string, { name: string; category: TagCategory; affinity: number; posts: number }>;
  rarity: ReadonlyMap<string, number>;
  config: { categoryWeight: Readonly<Record<TagCategory, number>> };
};
type Engine<M extends View> = {
  withCatalogCategories(rated: readonly Rated[], categories: Readonly<Record<string, TagCategory>>): Rated[];
  withRarity(model: M, counts: Counts): M;
  scorePost(model: M, post: Pick<Post, "tags" | "score">): { score: number; vetoed: boolean };
  planQueries(model: M, maxTags: number, random: () => number): { q: string; explore: boolean }[];
};

type Env = { now: Date; counts: Counts; baselines: treat.Baselines; skipped: readonly treat.Skipped[] };

type Built = {
  view: View;
  /** NaN for a vetoed Post. */
  scoreAll(posts: readonly Pooled[]): Float64Array;
  plan(seed: string): { q: string; explore: boolean }[];
};

type Variant = {
  name: string;
  prepare(raw: readonly Rated[], categories: Readonly<Record<string, TagCategory>>): Rated[];
  build(prepared: readonly Rated[], env: Env): Built;
  timeBuild(prepared: readonly Rated[], env: Env): number;
};

/** The service's seeded generator (mulberry32), so a plan here is the plan production would draw. */
function mulberry32(seed: number): () => number {
  let state = seed;

  return () => {
    state = (state + 0x6d2b79f5) | 0;

    let t = Math.imul(state ^ (state >>> 15), 1 | state);

    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const randomFrom = (seed: string) => mulberry32(createHash("sha1").update(seed).digest().readUInt32LE(0));

function variantOf<M extends View>(name: string, engine: Engine<M>, make: (rated: readonly Rated[], env: Env) => M): Variant {
  return {
    name,
    prepare: (raw, categories) => engine.withCatalogCategories(raw, categories),
    build(prepared, env) {
      const model = make(prepared, env);
      const strongest = [...model.affinities.values()].toSorted((a, b) => Math.abs(b.affinity) - Math.abs(a.affinity)).slice(0, RARITY_TAGS);
      const known = Object.fromEntries(strongest.flatMap(({ name: tag }) => (env.counts[tag] === undefined ? [] : [[tag, env.counts[tag]]])));
      const ranked = engine.withRarity(model, known);

      return {
        view: ranked,
        scoreAll: (posts) =>
          Float64Array.from(posts, (post) => {
            // Held-out Posts have no upvote score, so pool Posts are scored without theirs too: otherwise only the pool earns the quality term, and a model that pushes pool fits below 0 wins by taking that term away.
            const { score, vetoed } = engine.scorePost(ranked, { tags: post.tags, score: 0 });

            return vetoed ? Number.NaN : score;
          }),
        plan: (seed) => engine.planQueries(ranked, PLAN_WIDTH, randomFrom(seed)),
      };
    },
    timeBuild(prepared, env) {
      const start = performance.now();

      make(prepared, env);

      return performance.now() - start;
    },
  };
}

const controlVariant = () => variantOf("control", control, (rated, env) => control.buildModel(rated, { now: env.now }));

function treatmentVariant(name: string, patch: Partial<treat.TasteConfig> | ((base: treat.TasteConfig) => Partial<treat.TasteConfig>)): Variant {
  const config = { ...treat.DEFAULT_CONFIG, ...(typeof patch === "function" ? patch(treat.DEFAULT_CONFIG) : patch) };

  return variantOf(name, treat, (rated, env) => treat.buildModel(rated, { config, now: env.now, baselines: env.baselines, skipped: env.skipped }));
}

/** Every treatment knob at its off value: the treatment must then equal the control. */
const KNOBS_OFF = { contextWeight: 0, skipWeight: 0 } as const;

/** Whether src/taste/taste-model.ts already carries the context knobs; without them the treatment variants are skipped. */
const treatmentLanded = Object.hasOwn(treat.DEFAULT_CONFIG, "contextWeight");

const VARIANTS: Variant[] = [
  controlVariant(),
  ...(treatmentLanded
    ? [
        treatmentVariant("treatment-off", KNOBS_OFF),
        treatmentVariant("treatment", treat.DEFAULT_CONFIG),
        treatmentVariant("treatment + skip -0.05", { skipWeight: -0.05 }),
        treatmentVariant("no-context-term", { contextWeight: 0 }),
        treatmentVariant("no-pairs", { pairWeight: 0 }),
      ]
    : []),
];


function ratingsOf(rows: z.infer<typeof actionRow>[]): Rated[] {
  const byPost = new Map<string, { favorite: 0 | 1; vote: -1 | 0 | 1; quality: boolean; at: Date; tags: z.infer<typeof tagSchema>[] | null }>();

  for (const row of rows) {
    const entry = byPost.get(row.post_id) ?? { favorite: 0, vote: 0, quality: false, at: row.updated_at, tags: null };

    if (row.kind === "favorite") {
      entry.favorite = row.value === 1 ? 1 : 0;
    } else {
      entry.vote = row.value === 1 ? 1 : row.value === -1 ? -1 : 0;
      entry.quality = row.reason === "quality";
    }

    entry.tags ??= row.tags;
    entry.at = entry.at > row.updated_at ? entry.at : row.updated_at;
    byPost.set(row.post_id, entry);
  }

  return [...byPost]
    .filter(([, entry]) => entry.tags !== null && control.weightOf(entry) !== 0)
    .map(([postId, entry]) => Object.assign({}, entry, { postId, tags: entry.tags ?? [] }));
}

const isLiked = (rated: Rated) => control.weightOf(rated) > 0;

/** FNV-1a of the post id: even is the dev half, odd the test half. */
function halfOf(postId: string): Half {
  let hash = 0x811c9dc5;

  for (const char of postId) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  }

  return hash % 2 === 0 ? "dev" : "test";
}


type SourceApi = {
  name: string;
  neutralPages: number;
  limit: number;
  /** Whether order:random over a whole search can time out (Danbooru's does on large tags), so random pools sample id windows instead. */
  randomTimesOut: boolean;
  url(query: Record<string, string>): string;
  parse(json: unknown): Pooled[];
};

const danbooruRow = z.object({
  id: z.number(),
  score: z.number(),
  tag_string_artist: z.string(),
  tag_string_character: z.string(),
  tag_string_copyright: z.string(),
  tag_string_general: z.string(),
  tag_string_meta: z.string(),
});

const DANBOORU_FIELDS = [
  ["tag_string_artist", "artist"],
  ["tag_string_character", "character"],
  ["tag_string_copyright", "copyright"],
  ["tag_string_general", "general"],
  ["tag_string_meta", "meta"],
] as const;

const e621Row = z.object({
  id: z.number(),
  score: z.object({ total: z.number() }),
  tags: z.record(z.string(), z.array(z.string())),
});

// Mirrors CATEGORY_GROUPS in src/sources/e621/e621.adapter.ts:88-98, which is not exported.
const E621_GROUPS: [string, TagCategory][] = [
  ["artist", "artist"],
  ["copyright", "copyright"],
  ["character", "character"],
  ["general", "general"],
  ["species", "general"],
  ["lore", "general"],
  ["meta", "meta"],
  ["contributor", "meta"],
  ["invalid", "meta"],
];

const SOURCE_APIS: Record<string, SourceApi> = {
  danbooru: {
    name: "danbooru",
    neutralPages: 5,
    limit: 200,
    randomTimesOut: true,
    url: (query) => `https://danbooru.donmai.us/posts.json?${String(new URLSearchParams(query))}`,
    parse: (json) =>
      z.array(danbooruRow).parse(json).map((post) => ({
        id: `danbooru:${post.id}`,
        score: post.score,
        tags: DANBOORU_FIELDS.flatMap(([field, category]) =>
          post[field].split(" ").filter(Boolean).map((name) => ({ name, category, postCount: null }))
        ),
      })),
  },
  e621: {
    name: "e621",
    neutralPages: 3,
    limit: 320,
    randomTimesOut: false,
    // v1=true is the legacy shape the e621 adapter reads; the default shape no longer nests tags by category.
    url: (query) => `https://e621.net/posts.json?${String(new URLSearchParams({ ...query, v1: "true" }))}`,
    parse: (json) =>
      z.object({ posts: z.array(e621Row) }).parse(json).posts.map((post) => ({
        id: `e621:${post.id}`,
        score: post.score.total,
        tags: E621_GROUPS.flatMap(([group, category]) => (post.tags[group] ?? []).map((name) => ({ name, category, postCount: null }))),
      })),
  },
};

let lastRequest = 0;

async function getJson(url: string): Promise<unknown> {
  for (const attempt of [0, 1, 2, 3, 4]) {
    // One request at a time, at most one per second, as the Sources ask.
    // oxlint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, lastRequest + (attempt === 0 ? 2000 : 10_000 * attempt) - Date.now())));
    lastRequest = Date.now();

    // oxlint-disable-next-line no-await-in-loop
    const response = await fetch(url, { headers: { "user-agent": USER_AGENT } });

    if (response.ok) {
      // oxlint-disable-next-line no-await-in-loop
      return response.json();
    }

    if (attempt === 4 || response.status !== 429) {
      throw new Error(`${response.status} from ${url}`);
    }
  }

  throw new Error("unreachable");
}

// The cache files are written by this script; a file that does not match its shape counts as missing.
const cachedTag = tagSchema.extend({ postCount: z.null() });
const cachedPool = z.object({ id: z.string(), score: z.number(), tags: z.array(cachedTag) });

async function readCache<T>(file: string, schema: z.ZodType<T>, fallback: T): Promise<T> {
  try {
    return schema.parse(JSON.parse(await readFile(file, "utf8")));
  } catch {
    return fallback;
  }
}

const NEUTRAL_WINDOW = 250_000;
const NEUTRAL_PER_WINDOW = 20;
const CONTEXT_WINDOW = 1_000_000;
const CONTEXT_PER_WINDOW = 16;

const numericId = (id: string) => Number(id.slice(id.indexOf(":") + 1));
const timedOut = (error: unknown) => error instanceof Error && error.message.startsWith("500 ");

type Fixtures = {
  neutral: Pooled[];
  neutralRandom: Pooled[];
  /** The newest Posts of each context's tag, newest first: the baseline sample and the newest ranking pool. */
  contexts: Map<string, Pooled[]>;
  contextsRandom: Map<string, Pooled[]>;
  /** Fresh tags of every Post the feed served the Account, rated or not; null when the Source no longer has it. */
  served: Map<string, Tag[] | null>;
};

const uniqueById = (posts: readonly Pooled[]) => [...new Map(posts.map((post) => [post.id, post])).values()];

async function loadFixtures(api: SourceApi, cacheDir: string, contextTags: readonly string[], servedIds: readonly string[], refresh: boolean): Promise<Fixtures> {
  await mkdir(cacheDir, { recursive: true });

  const file = (name: string) => path.join(cacheDir, name);
  const load = <T>(name: string, schema: z.ZodType<T>, fallback: T) => (refresh ? Promise.resolve(fallback) : readCache<T>(file(name), schema, fallback));
  let neutral = await load<Pooled[]>("neutral.json", z.array(cachedPool), []);
  let neutralRandom = await load<Pooled[]>("neutral-random.json", z.array(cachedPool), []);
  const contexts = await load<Record<string, Pooled[]>>("contexts.json", z.record(z.string(), z.array(cachedPool)), {});
  const contextsRandom = await load<Record<string, Pooled[]>>("contexts-random.json", z.record(z.string(), z.array(cachedPool)), {});
  const served = await load<Record<string, Tag[] | null>>("served.json", z.record(z.string(), z.array(cachedTag).nullable()), {});
  const limit = String(api.limit);

  async function windowSample(prefix: string, span: number, perWindow: number): Promise<Pooled[]> {
    const drawn: Pooled[] = [];

    const newestId = Math.max(0, ...neutral.map((post) => numericId(post.id)));

    for (let from = 1; from <= newestId; from += span) {
      try {
        drawn.push(
          // oxlint-disable-next-line no-await-in-loop
          ...api.parse(await getJson(api.url({ tags: `${prefix}id:${from}..${from + span - 1} order:random`, limit: String(perWindow) })))
        );
      } catch (error) {
        if (!timedOut(error)) {
          throw error;
        }
      }
    }

    return uniqueById(drawn);
  }

  if (neutral.length === 0) {
    for (let page = 1; page <= api.neutralPages; page += 1) {
      // oxlint-disable-next-line no-await-in-loop
      neutral.push(...api.parse(await getJson(api.url({ limit, page: String(page) }))));
    }

    neutral = uniqueById(neutral);
    await writeFile(file("neutral.json"), JSON.stringify(neutral));
  }

  if (neutralRandom.length === 0) {
    if (api.randomTimesOut) {
      // A plain order:random times out on Danbooru, so draw a few random Posts from each equal slice of the id range: uniform over eras.
      neutralRandom = await windowSample("", NEUTRAL_WINDOW, NEUTRAL_PER_WINDOW);
    } else {
      for (let request = 0; request < RANDOM_NEUTRAL_MAX_REQUESTS && neutralRandom.length < RANDOM_NEUTRAL_TARGET; request += 1) {
        // oxlint-disable-next-line no-await-in-loop
        neutralRandom = uniqueById([...neutralRandom, ...api.parse(await getJson(api.url({ tags: "order:random", limit })))]);
      }
    }

    await writeFile(file("neutral-random.json"), JSON.stringify(neutralRandom));
  }

  for (const tag of contextTags.filter((name) => !(name in contexts))) {
    // oxlint-disable-next-line no-await-in-loop
    contexts[tag] = api.parse(await getJson(api.url({ tags: tag, limit })));
    // oxlint-disable-next-line no-await-in-loop
    await writeFile(file("contexts.json"), JSON.stringify(contexts));
  }

  for (const tag of contextTags.filter((name) => !(name in contextsRandom))) {
    try {
      // oxlint-disable-next-line no-await-in-loop
      contextsRandom[tag] = api.parse(await getJson(api.url({ tags: `${tag} order:random`, limit })));
    } catch (error) {
      if (!timedOut(error) || !api.randomTimesOut) {
        throw error;
      }

      // A tag too large to shuffle: shuffle inside id slices of it instead.
      // oxlint-disable-next-line no-await-in-loop
      contextsRandom[tag] = await windowSample(`${tag} `, CONTEXT_WINDOW, CONTEXT_PER_WINDOW);
      process.stderr.write(`random pool of ${tag} sampled by id slices (order:random timed out)\n`);
    }

    // oxlint-disable-next-line no-await-in-loop
    await writeFile(file("contexts-random.json"), JSON.stringify(contextsRandom));
  }

  const missing = servedIds.filter((id) => !(id in served));
  const batch = 100;

  for (let at = 0; at < missing.length; at += batch) {
    const ids = missing.slice(at, at + batch);
    const numeric = ids.map((id) => id.slice(id.indexOf(":") + 1));
    // oxlint-disable-next-line no-await-in-loop
    const found = new Map(api.parse(await getJson(api.url({ tags: `id:${numeric.join(",")}`, limit }))).map((post) => [post.id, post.tags]));

    for (const id of ids) {
      served[id] = found.get(id) ?? null;
    }

    // oxlint-disable-next-line no-await-in-loop
    await writeFile(file("served.json"), JSON.stringify(served));
  }

  return {
    neutral,
    neutralRandom,
    contexts: new Map(Object.entries(contexts)),
    contextsRandom: new Map(Object.entries(contextsRandom)),
    served: new Map(Object.entries(served)),
  };
}


type ContextKind = "character" | "copyright";
type Held = { rated: Rated; liked: boolean; half: Half; context: { name: string; kind: ContextKind } | null };

/** The qualifying character with the most liked Posts, else the qualifying copyright with the most. Defined on the full data. */
function holdOut(rated: readonly Rated[], unified: readonly Rated[]): { held: Held[]; contexts: Map<string, ContextKind> } {
  const liked = unified.filter(isLiked);
  const likedCount = new Map<string, { kind: ContextKind; posts: number }>();

  for (const post of liked) {
    for (const tag of post.tags) {
      if (tag.category === "character" || tag.category === "copyright") {
        const entry = likedCount.get(tag.name) ?? { kind: tag.category, posts: 0 };

        entry.posts += 1;
        likedCount.set(tag.name, entry);
      }
    }
  }

  const qualifying = new Map([...likedCount].filter(([, entry]) => entry.posts >= CONTEXT_MIN_LIKED).map(([name, entry]) => [name, entry.kind]));
  const contextOf = (post: Rated) => {
    const mine = post.tags.flatMap((tag) => {
      const kind = qualifying.get(tag.name);

      return kind ? [{ name: tag.name, kind, posts: likedCount.get(tag.name)?.posts ?? 0 }] : [];
    });
    const best = (kind: ContextKind) => mine.filter((entry) => entry.kind === kind).toSorted((a, b) => b.posts - a.posts || a.name.localeCompare(b.name))[0];
    const found = best("character") ?? best("copyright");

    return found ? { name: found.name, kind: found.kind } : null;
  };

  return {
    held: rated.map((post, index) => {
      const unifiedPost = unified[index] ?? post;

      return { rated: post, liked: isLiked(post), half: halfOf(post.postId), context: isLiked(post) ? contextOf(unifiedPost) : null };
    }),
    contexts: qualifying,
  };
}


type Summary = { n: number; mean: number; top10: number };
type Slices = { all: Summary; dev: Summary; test: Summary };
type Interval = { mean: number; lo: number; hi: number };
type Scored = { postId: string; half: Half; value: number };

const average = (values: readonly number[]) => (values.length === 0 ? Number.NaN : values.reduce((sum, v) => sum + v, 0) / values.length);

const summarize = (values: readonly number[]): Summary => ({ n: values.length, mean: average(values), top10: values.length === 0 ? Number.NaN : values.filter((v) => v >= 0.9).length / values.length });

const slices = (items: readonly Scored[]): Slices => ({
  all: summarize(items.map((item) => item.value)),
  dev: summarize(items.filter((item) => item.half === "dev").map((item) => item.value)),
  test: summarize(items.filter((item) => item.half === "test").map((item) => item.value)),
});

const flat = (score: number) => (Number.isNaN(score) ? -1 : score);

/** Share of the pool a Post outscores; a tie counts half, a vetoed Post scores -1. */
function percentile(own: number, pool: Float64Array): number {
  const mine = flat(own);
  let beaten = 0;

  for (const score of pool) {
    const theirs = flat(score);

    beaten += mine > theirs ? 1 : mine === theirs ? 0.5 : 0;
  }

  return beaten / pool.length;
}

function bootstrap(diffs: readonly number[]): Interval {
  if (diffs.length === 0) {
    return { mean: Number.NaN, lo: Number.NaN, hi: Number.NaN };
  }

  const random = mulberry32(BOOTSTRAP_SEED);
  const means = Array.from({ length: BOOTSTRAP_RESAMPLES }, () => {
    let sum = 0;

    for (let i = 0; i < diffs.length; i += 1) {
      sum += diffs[Math.floor(random() * diffs.length)] ?? 0;
    }

    return sum / diffs.length;
  }).toSorted((a, b) => a - b);

  return { mean: average(diffs), lo: means[Math.floor(0.025 * BOOTSTRAP_RESAMPLES)] ?? Number.NaN, hi: means[Math.ceil(0.975 * BOOTSTRAP_RESAMPLES) - 1] ?? Number.NaN };
}

const intervals = (treatment: readonly Scored[], baseline: readonly Scored[]): Record<"all" | Half, Interval> => {
  const base = new Map(baseline.map((item) => [item.postId, item.value]));
  const paired = treatment.flatMap((item) => (base.has(item.postId) ? [{ half: item.half, diff: item.value - (base.get(item.postId) ?? 0) }] : []));

  return {
    all: bootstrap(paired.map((pair) => pair.diff)),
    dev: bootstrap(paired.filter((pair) => pair.half === "dev").map((pair) => pair.diff)),
    test: bootstrap(paired.filter((pair) => pair.half === "test").map((pair) => pair.diff)),
  };
};

const median = (values: readonly number[]) => {
  const sorted = values.toSorted((a, b) => a - b);

  return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
};


type PoolName = "neutral" | "neutralRandom" | "within" | "withinRandom";

/** Builds one value per PoolName, in the same key order as the pools. */
const perPool = <A, B>(pools: Record<PoolName, A>, f: (pool: A) => B): Record<PoolName, B> => ({
  neutral: f(pools.neutral),
  neutralRandom: f(pools.neutralRandom),
  within: f(pools.within),
  withinRandom: f(pools.withinRandom),
});
type Held1 = {
  /** Position in data.held, so rows from several workers merge back in the serial order. */
  index: number;
  postId: string;
  liked: boolean;
  half: Half;
  /** Percentile of the held-out Post in each pool; the within pools are null for a Post without a context or a pool. */
  value: Record<PoolName, number | null>;
  kind: ContextKind | null;
  /** Every score behind the percentiles, own score last, for the equivalence check. */
  trace: Record<PoolName, Float64Array | null>;
};

/** A served Post with fresh tags and a rating status. */
type ServedPost = { post: Pooled; fold: number };

type Data = {
  raw: readonly Rated[];
  categories: Readonly<Record<string, TagCategory>>;
  held: readonly Held[];
  half: HalfFilter;
  neutral: readonly Pooled[];
  neutralRandom: readonly Pooled[];
  contextPools: ReadonlyMap<string, readonly Pooled[]>;
  contextRandomPools: ReadonlyMap<string, readonly Pooled[]>;
  /** Served Posts the Account liked, with fresh tags. */
  servedLiked: readonly ServedPost[];
  /** Served Posts the Account never rated, with fresh tags. */
  servedNever: readonly ServedPost[];
  env: Env;
};

const asPooled = (post: Rated): Pooled => ({ id: post.postId, score: 0, tags: post.tags.map((tag) => ({ ...tag, postCount: null })) });

const inHalf = (half: HalfFilter, postId: string) => half === "all" || halfOf(postId) === half;

/** S1, S1r, S2 and S2r share one leave-one-out pass: a model without the held-out Post ranks it in each pool. */
function leaveOneOut(variant: Variant, data: Data, keepTrace: boolean, indices: readonly number[]): Held1[] {
  const prepared = variant.prepare(data.raw, data.categories);

  return indices.flatMap((index) => {
    const held = data.held[index];

    if (!held) {
      return [];
    }

    const built = variant.build(
      prepared.filter((_, i) => i !== index),
      data.env
    );
    const own = built.scoreAll([asPooled(held.rated)])[0] ?? Number.NaN;
    const name = held.context?.name;
    const pools: Record<PoolName, readonly Pooled[] | undefined> = {
      neutral: data.neutral,
      neutralRandom: data.neutralRandom,
      within: name === undefined ? undefined : data.contextPools.get(name),
      withinRandom: name === undefined ? undefined : data.contextRandomPools.get(name),
    };
    const scores = perPool(pools, (pool) => (pool && pool.length > 0 ? built.scoreAll(pool) : null));
    const value = perPool(scores, (pool) => (pool ? percentile(own, pool) : null));
    const trace = perPool(scores, (pool) => (keepTrace && pool ? Float64Array.of(...pool, own) : null));

    return [{ index, postId: held.rated.postId, liked: held.liked, half: held.half, value, kind: held.context?.kind ?? null, trace }];
  });
}

const within = (pick: "within" | "withinRandom") => (rows: readonly Held1[], kind?: ContextKind): Scored[] =>
  rows.flatMap((row) => {
    const value = row.value[pick];

    return value !== null && (!kind || row.kind === kind) ? [{ postId: row.postId, half: row.half, value }] : [];
  });

const s1Items = within("within");
const s1rItems = within("withinRandom");

const neutralItems = (pick: "neutral" | "neutralRandom") => (rows: readonly Held1[], liked: boolean): Scored[] =>
  rows.flatMap((row) => {
    const value = row.value[pick];

    return row.liked === liked && value !== null ? [{ postId: row.postId, half: row.half, value }] : [];
  });

const s2Items = neutralItems("neutral");
const s2rItems = neutralItems("neutralRandom");

function temporal(variant: Variant, data: Data): { items: Scored[]; built: Built; test: Rated[] } {
  const sorted = data.raw.toSorted((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
  const cut = Math.floor(sorted.length * TRAIN_SHARE);
  const newest = sorted.slice(cut).filter(isLiked);
  const now = newest[0]?.at ?? data.env.now;
  const test = newest.filter((post) => inHalf(data.half, post.postId));
  const env = { ...data.env, now, skipped: data.env.skipped.filter((skip) => skip.at === null || skip.at <= now) };
  const built = variant.build(variant.prepare(sorted.slice(0, cut), data.categories), env);
  const pool = built.scoreAll(data.neutral);
  const own = built.scoreAll(test.map(asPooled));

  return { items: test.map((post, i) => ({ postId: post.postId, half: halfOf(post.postId), value: percentile(own[i] ?? Number.NaN, pool) })), built, test };
}

/** FNV-1a of the post id modulo the number of folds. A different modulus from the dev and test halves, so folds are not the halves. */
function foldOf(postId: string): number {
  let hash = 0x811c9dc5;

  for (const char of postId) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  }

  return hash % SERVED_FOLDS;
}

/**
 * S7, diagnostic. Among Posts the feed served, does the model put the liked ones first? Fold k trains without fold k's
 * liked served Posts (and, for skip variants, without fold k's never-rated served Posts) and ranks each liked Post of
 * the fold among the fold's never-rated served Posts, both sides with fresh tags.
 */
function servedTest(variant: Variant, data: Data): Scored[] {
  const prepared = variant.prepare(data.raw, data.categories);

  return Array.from({ length: SERVED_FOLDS }, (_, fold) => fold).flatMap((fold) => {
    const positives = data.servedLiked.filter((entry) => entry.fold === fold);
    const negatives = data.servedNever.filter((entry) => entry.fold === fold);
    const wanted = positives.filter((entry) => inHalf(data.half, entry.post.id));

    if (wanted.length === 0 || negatives.length === 0) {
      return [];
    }

    const left = new Set(positives.map((entry) => entry.post.id));
    const skipped = data.env.skipped.filter((skip) => foldOf(skip.postId) !== fold);
    const built = variant.build(
      prepared.filter((post) => !left.has(post.postId)),
      { ...data.env, skipped }
    );
    const pool = built.scoreAll(negatives.map((entry) => entry.post));
    const own = built.scoreAll(wanted.map((entry) => entry.post));

    return wanted.map((entry, i) => ({ postId: entry.post.id, half: halfOf(entry.post.id), value: percentile(own[i] ?? Number.NaN, pool) }));
  });
}

const distinctDays = (rated: readonly Rated[]) => new Set(rated.flatMap((post) => (post.at ? [post.at.toISOString().slice(0, 10)] : []))).size;

/** Share of the newest liked Posts whose tags contain every tag of at least one planned non-explore search, and the plan's size. */
function planCoverage(built: Built, test: readonly Rated[]): { coverage: Slices; queriesPerPlan: number; exploitPerPlan: number } {
  const plans = Array.from({ length: COVERAGE_SEEDS }, (_, i) => built.plan(`coverage-${i}`));
  const searches = plans.map((plan) => plan.filter((query) => !query.explore).map((query) => query.q.split(" ").filter(Boolean)));
  const covered = test.map((post) => {
    const names = new Set(post.tags.map((tag) => tag.name));

    return { postId: post.postId, half: halfOf(post.postId), value: average(searches.map((plan) => (plan.some((tags) => tags.every((tag) => names.has(tag))) ? 1 : 0))) };
  });

  return { coverage: slices(covered), queriesPerPlan: average(plans.map((plan) => plan.length)), exploitPerPlan: average(searches.map((plan) => plan.length)) };
}

type Lookalike = { count: number; top: { name: string; share: number }[] };

/** Of the strongest liked general tags, how many come from one character: the design of a character leaking into a global tag. */
function lookalikes(built: Built, unified: readonly Rated[]): Lookalike {
  const liked = unified.filter(isLiked);
  const { categoryWeight } = built.view.config;
  const strength = (tag: { category: TagCategory; affinity: number; name: string }) => categoryWeight[tag.category] * tag.affinity * (built.view.rarity.get(tag.name) ?? 1);
  const top = [...built.view.affinities.values()]
    .filter((tag) => tag.category === "general" && tag.affinity > 0)
    .toSorted((a, b) => strength(b) - strength(a))
    .slice(0, LOOKALIKE_TOP);
  const shared = (name: string) => {
    const carrying = liked.filter((post) => post.tags.some((tag) => tag.name === name));
    const byCharacter = new Map<string, number>();

    for (const post of carrying) {
      for (const tag of post.tags.filter((t) => t.category === "character")) {
        byCharacter.set(tag.name, (byCharacter.get(tag.name) ?? 0) + 1);
      }
    }

    return carrying.length === 0 ? 0 : Math.max(0, ...byCharacter.values()) / carrying.length;
  };
  const shares = top.map((tag) => ({ name: tag.name, share: shared(tag.name) }));

  return { count: shares.filter((entry) => entry.share >= LOOKALIKE_SHARE).length, top: shares };
}

type Equivalence = { maxScoreDiff: number; plansIdentical: boolean; pass: boolean };

/** The treatment with every knob off must score and plan exactly as the control. */
function equivalence(controlRows: readonly Held1[], offRows: readonly Held1[], controlBuilt: Built, offBuilt: Built): Equivalence {
  let maxScoreDiff = 0;
  const compare = (a: Float64Array | null, b: Float64Array | null) => {
    if (a === null || b === null || a.length !== b.length) {
      maxScoreDiff = a === b ? maxScoreDiff : Number.POSITIVE_INFINITY;

      return;
    }

    for (const [i, x] of a.entries()) {
      const y = b[i] ?? Number.NaN;
      const diff = Number.isNaN(x) || Number.isNaN(y) ? (Number.isNaN(x) && Number.isNaN(y) ? 0 : Number.POSITIVE_INFINITY) : Math.abs(x - y);

      maxScoreDiff = Math.max(maxScoreDiff, diff);
    }
  };

  for (const [i, row] of controlRows.entries()) {
    for (const pick of ["neutral", "neutralRandom", "within", "withinRandom"] as const) {
      compare(row.trace[pick], offRows[i]?.trace[pick] ?? null);
    }
  }

  const plansIdentical = Array.from({ length: EQUIVALENCE_SEEDS }, (_, i) => `equivalence-${i}`).every(
    (seed) => JSON.stringify(controlBuilt.plan(seed)) === JSON.stringify(offBuilt.plan(seed))
  );

  return { maxScoreDiff, plansIdentical, pass: maxScoreDiff === 0 && plansIdentical };
}

function cost(variant: Variant, prepared: readonly Rated[], env: Env): number {
  variant.timeBuild(prepared, env);
  variant.timeBuild(prepared, env);

  return median(Array.from({ length: TIMING_RUNS }, () => variant.timeBuild(prepared, env)));
}


type Deltas = Record<"all" | Half, Interval>;
type VariantResult = {
  s1: Record<"all" | "characters" | "copyrights", Slices>;
  s1r: Slices;
  s2: { liked: Slices; disliked: Slices };
  s2r: { liked: Slices; disliked: Slices };
  s3: Slices;
  s7: Slices;
  s4: Lookalike;
  s6: { medianMs: number };
  plan: { coverage: Slices; queriesPerPlan: number; exploitPerPlan: number };
  seconds: number;
  deltaVsControl: { s1: Deltas; s1r: Deltas; s2: Deltas; s2r: Deltas; s3: Deltas; s7: Deltas } | null;
};

type Items = { s1: Scored[]; s1r: Scored[]; s2: Scored[]; s2r: Scored[]; s3: Scored[]; s7: Scored[] };

type Task = { variant: string; indices: number[]; keepTrace: boolean };

/** Leave-one-out is independent per held-out Post, so workers take interleaved slices and the rows merge back in serial order. */
async function parallelLeaveOneOut(workers: readonly Worker[], variant: Variant, data: Data, keepTrace: boolean): Promise<Held1[]> {
  const todo = data.held.flatMap((held, index) => (inHalf(data.half, held.rated.postId) ? [index] : []));

  if (workers.length === 0) {
    return leaveOneOut(variant, data, keepTrace, todo);
  }

  const chunks = await Promise.all(
    workers.map(
      (worker, w) =>
        new Promise<Held1[]>((resolve, reject) => {
          worker.once("message", resolve);
          worker.once("error", reject);
          // oxlint-disable-next-line unicorn/require-post-message-target-origin
          worker.postMessage({ variant: variant.name, indices: todo.filter((_, k) => k % workers.length === w), keepTrace } satisfies Task);
        })
    )
  );

  return chunks.flat().toSorted((a, b) => a.index - b.index);
}

/** A worker gets the data once, then answers one Task at a time with its rows. */
function startWorkers(count: number, data: Data): Worker[] {
  return Array.from({ length: count }, () => {
    const worker = new Worker(new URL(import.meta.url));

    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    worker.postMessage(data);

    return worker;
  });
}

async function evaluate(data: Data, variants: readonly Variant[], workerCount: number) {
  const workers = startWorkers(workerCount, data);
  const results: Record<string, VariantResult> = {};
  const traces = new Map<string, { rows: Held1[]; built: Built }>();
  const raw: Record<string, Items> = {};

  for (const variant of variants) {
    const started = performance.now();

    process.stderr.write(`running ${variant.name}\n`);

    const keepTrace = variant.name === "control" || variant.name === "treatment-off";
    const pending = parallelLeaveOneOut(workers, variant, data, keepTrace);
    const prepared = variant.prepare(data.raw, data.categories);
    const built = variant.build(prepared, data.env);
    const later = temporal(variant, data);
    const s7 = servedTest(variant, data);
    // oxlint-disable-next-line no-await-in-loop
    const rows = await pending;
    const items: Items = { s1: s1Items(rows), s1r: s1rItems(rows), s2: s2Items(rows, true), s2r: s2rItems(rows, true), s3: later.items, s7 };

    raw[variant.name] = items;

    if (keepTrace) {
      traces.set(variant.name, { rows, built });
    }

    results[variant.name] = {
      s1: { all: slices(items.s1), characters: slices(s1Items(rows, "character")), copyrights: slices(s1Items(rows, "copyright")) },
      s1r: slices(items.s1r),
      s2: { liked: slices(items.s2), disliked: slices(s2Items(rows, false)) },
      s2r: { liked: slices(items.s2r), disliked: slices(s2rItems(rows, false)) },
      s3: slices(items.s3),
      s7: slices(items.s7),
      s4: lookalikes(built, unifiedOf(variant, data)),
      s6: { medianMs: cost(variant, prepared, data.env) },
      plan: planCoverage(later.built, later.test),
      seconds: (performance.now() - started) / 1000,
      deltaVsControl: null,
    };
    process.stderr.write(`done ${variant.name} in ${results[variant.name]?.seconds.toFixed(1)}s\n`);
  }

  const base = raw.control;

  for (const variant of variants) {
    const mine = raw[variant.name];
    const result = results[variant.name];

    if (variant.name !== "control" && base && mine && result) {
      result.deltaVsControl = {
        s1: intervals(mine.s1, base.s1),
        s1r: intervals(mine.s1r, base.s1r),
        s2: intervals(mine.s2, base.s2),
        s2r: intervals(mine.s2r, base.s2r),
        s3: intervals(mine.s3, base.s3),
        s7: intervals(mine.s7, base.s7),
      };
    }
  }

  await Promise.all(workers.map((worker) => worker.terminate()));

  const control1 = traces.get("control");
  const off = traces.get("treatment-off");

  return { results, equivalence: control1 && off ? equivalence(control1.rows, off.rows, control1.built, off.built) : null };
}

/** The ratings as the model sees them for structure tests: catalog categories, then one category per tag. */
const unifiedOf = (variant: Variant, data: Data): Rated[] => control.withUnifiedCategories(variant.prepare(data.raw, data.categories));


const fmt = (value: number, digits = 3) => (Number.isNaN(value) ? "n/a".padStart(digits + 2) : value.toFixed(digits));
const cell = (summary: Summary) => `${fmt(summary.mean)} ${fmt(summary.top10, 2)} (${String(summary.n).padStart(3)})`;
const interval = (value: Interval | undefined) => (value ? `${value.mean >= 0 ? "+" : ""}${fmt(value.mean)} [${fmt(value.lo)}, ${fmt(value.hi)}]` : "");

function table(title: string, header: readonly string[], rows: readonly (readonly string[])[]) {
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i]?.length ?? 0)));
  const line = (cells: readonly string[]) => cells.map((c, i) => c.padEnd(widths[i] ?? 0)).join(" | ");

  process.stdout.write(`\n${title}\n${line(header)}\n${widths.map((w) => "-".repeat(w)).join("-+-")}\n${rows.map(line).join("\n")}\n`);
}

function report(results: Record<string, VariantResult>, equivalenceResult: Equivalence | null, data: Data) {
  const rowsOf = (cells: (r: VariantResult) => string[]) => Object.entries(results).map(([name, r]) => [name].concat(cells(r)));
  const delta = (pick: "s1" | "s1r" | "s2" | "s2r" | "s3" | "s7") => (r: VariantResult) => [interval(r.deltaVsControl?.[pick].dev), interval(r.deltaVsControl?.[pick].test)];

  process.stdout.write("\nEach cell: mean percentile, share >= 0.9, (n). Percentile is the share of the pool a held-out Post outscores; 0.5 is chance.\n");
  table("S1 within-context (liked Post ranked among its context's own Posts)", ["variant", "all", "dev", "test", "characters", "copyrights"], rowsOf((r) => [cell(r.s1.all.all), cell(r.s1.all.dev), cell(r.s1.all.test), cell(r.s1.characters.all), cell(r.s1.copyrights.all)]));
  table("S1 paired bootstrap, mean(variant - control) [95% interval]", ["variant", "dev", "test"], rowsOf(delta("s1")));
  table("S2 neutral leave-one-out (liked, then disliked; disliked should be low)", ["variant", "liked all", "liked dev", "liked test", "disliked all", "disliked dev", "disliked test"], rowsOf((r) => [cell(r.s2.liked.all), cell(r.s2.liked.dev), cell(r.s2.liked.test), cell(r.s2.disliked.all), cell(r.s2.disliked.dev), cell(r.s2.disliked.test)]));
  table("S2 paired bootstrap on liked, mean(variant - control) [95% interval]", ["variant", "dev", "test"], rowsOf(delta("s2")));

  table("S1r within-context, random-order pool of the context's tag (era-neutral)", ["variant", "all", "dev", "test", "delta dev", "delta test"], rowsOf((r) => [cell(r.s1r.all), cell(r.s1r.dev), cell(r.s1r.test), ...delta("s1r")(r)]));
  table("S2r neutral leave-one-out, random-order pool (liked, then disliked)", ["variant", "liked all", "liked dev", "liked test", "disliked all", "disliked dev", "disliked test"], rowsOf((r) => [cell(r.s2r.liked.all), cell(r.s2r.liked.dev), cell(r.s2r.liked.test), cell(r.s2r.disliked.all), cell(r.s2r.disliked.dev), cell(r.s2r.disliked.test)]));
  table("S2r paired bootstrap on liked, mean(variant - control) [95% interval]", ["variant", "dev", "test"], rowsOf(delta("s2r")));
  table(`S7 DIAGNOSTIC served test (${SERVED_FOLDS} folds: liked served Posts ranked among never-rated served Posts, fresh tags)`, ["variant", "all", "dev", "test", "delta dev", "delta test"], rowsOf((r) => [cell(r.s7.all), cell(r.s7.dev), cell(r.s7.test), ...delta("s7")(r)]));

  const days = distinctDays(data.raw);
  const testDays = distinctDays(data.raw.toSorted((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0)).slice(Math.floor(data.raw.length * TRAIN_SHARE)));

  process.stdout.write(`\nS3 temporal: ratings span ${days} distinct days (${testDays} in the newest 20%); imported ratings share an import time, which weakens this test.\n`);
  table("S3 temporal (train on the oldest 80%, newest 20% liked ranked in the neutral pool)", ["variant", "all", "dev", "test", "delta dev", "delta test"], rowsOf((r) => [cell(r.s3.all), cell(r.s3.dev), cell(r.s3.test), ...delta("s3")(r)]));
  table(`S4 lookalike: of the top ${LOOKALIKE_TOP} liked general tags, how many come >= ${LOOKALIKE_SHARE * 100}% from one character`, ["variant", "count"], rowsOf((r) => [String(r.s4.count)]));

  const left = results.control?.s4.top ?? [];
  const right = results.treatment?.s4.top ?? [];

  table("S4 top 15 side by side (tag, single-character share)", ["#", "control", "treatment"], Array.from({ length: 15 }, (_, i) => [String(i + 1), left[i] ? `${left[i].name} ${fmt(left[i].share, 2)}` : "", right[i] ? `${right[i].name} ${fmt(right[i].share, 2)}` : ""]));

  process.stdout.write(
    `\nS5 equivalence (treatment-off vs control): ${equivalenceResult ? `max |score diff| ${equivalenceResult.maxScoreDiff}, plans identical for ${EQUIVALENCE_SEEDS} seeds: ${equivalenceResult.plansIdentical}, ${equivalenceResult.pass ? "PASS" : "FAIL"}` : "not run (needs control and treatment-off)"}\n`
  );
  table("S6 cost: median buildModel ms over 20 runs on the full data; wall seconds per variant", ["variant", "ms", "seconds"], rowsOf((r) => [fmt(r.s6.medianMs, 2), fmt(r.seconds, 1)]));
  table(`Diagnostic: plan coverage (oldest-80% model, ${COVERAGE_SEEDS} seeds, newest liked Posts matched by a planned non-explore search)`, ["variant", "all", "dev", "test", "queries/plan", "non-explore/plan"], rowsOf((r) => [fmt(r.plan.coverage.all.mean), fmt(r.plan.coverage.dev.mean), fmt(r.plan.coverage.test.mean), fmt(r.plan.queriesPerPlan, 2), fmt(r.plan.exploitPerPlan, 2)]));
}

async function servedPicks(pool: Pool, accountId: string, source: string) {
  const { rows } = await pool.query(
    `select p.explore,
       count(*)::int as served,
       count(*) filter (where exists (select 1 from post_actions a where a.account_id = p.account_id and a.post_id = p.post_id and ((a.kind = 'favorite' and a.value = 1) or (a.kind = 'vote' and a.value = 1))))::int as liked,
       count(*) filter (where exists (select 1 from post_actions a where a.account_id = p.account_id and a.post_id = p.post_id and a.kind = 'vote' and a.value = -1))::int as disliked
     from for_you_picks p where p.account_id = $1 and p.source = $2 group by p.explore order by p.explore`,
    [accountId, source]
  );

  process.stdout.write("\nServed picks, by kind\n");

  for (const row of z.array(z.object({ explore: z.boolean(), served: z.number(), liked: z.number(), disliked: z.number() })).parse(rows)) {
    process.stdout.write(`${row.explore ? "explore" : "exploit"}: served ${row.served}, liked ${row.liked} (${row.served === 0 ? "n/a" : ((100 * row.liked) / row.served).toFixed(1)}%), disliked ${row.disliked}\n`);
  }

  if (rows.length === 0) {
    process.stdout.write("No picks served yet.\n");
  }
}

async function main() {
  const { values } = parseArgs({
    options: { source: { type: "string", default: "danbooru" }, account: { type: "string" }, variants: { type: "string" }, workers: { type: "string", default: String(Math.max(0, Math.min(6, availableParallelism() - 2))) }, half: { type: "string", default: "all" }, refresh: { type: "boolean", default: false } },
  });
  const api = SOURCE_APIS[values.source];
  const half = z.enum(["dev", "test", "all"]).parse(values.half);

  if (!api) {
    throw new Error(`unknown source ${values.source}; try ${Object.keys(SOURCE_APIS).join(" or ")}`);
  }

  if (!treatmentLanded) {
    process.stdout.write("src/taste/taste-model.ts has no context knobs yet: running the control only.\n");
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  try {
    const { rows: accounts } = await pool.query(
      values.account
        ? `select a.account_id, u.username from post_actions a join "user" u on u.id = a.account_id where u.username = $1 group by 1, 2`
        : `select a.account_id, u.username, count(*) n from post_actions a join "user" u on u.id = a.account_id group by 1, 2 order by n desc limit 1`,
      values.account ? [values.account] : []
    );
    const account = z.object({ account_id: z.string(), username: z.string().nullable() }).safeParse(accounts[0]);

    if (!account.success) {
      process.stdout.write("No Account with ratings found.\n");

      return;
    }

    const rows = z
      .array(actionRow)
      .parse((await pool.query("select * from post_actions where account_id = $1 and source = $2", [account.data.account_id, api.name])).rows);
    const raw = ratingsOf(rows);
    const ratedIds = new Set(rows.map((row) => row.post_id));
    const names = [...new Set(raw.flatMap((post) => post.tags.map((tag) => tag.name)))];
    const { rows: catalog } = await pool.query("select name, category, post_count from tags where source = $1 and name = any($2)", [api.name, names]);
    const tagRows = z.array(z.object({ name: z.string(), category: tagSchema.shape.category, post_count: z.number() })).parse(catalog);
    const categories: Record<string, TagCategory> = Object.fromEntries(tagRows.map((row) => [row.name, row.category]));
    const counts: Record<string, number> = Object.fromEntries(tagRows.map((row) => [row.name, row.post_count]));
    const unified = control.withUnifiedCategories(control.withCatalogCategories(raw, categories));
    const { held, contexts } = holdOut(raw, unified);

    const { rows: servedRows } = await pool.query("select post_id, served_at, tags from for_you_picks where account_id = $1 and source = $2", [account.data.account_id, api.name]);
    const served = z.array(z.object({ post_id: z.string(), served_at: z.date(), tags: z.array(tagSchema).nullable() })).parse(servedRows);
    const servedIds = new Set(served.map((row) => row.post_id));
    const fixtures = await loadFixtures(api, path.join(ROOT, "eval-cache", api.name), [...contexts.keys()], [...servedIds], values.refresh);
    const excluded = new Set([...ratedIds, ...servedIds]);
    const unseen = (posts: readonly Pooled[]) => posts.filter((post) => !excluded.has(post.id));
    const mapPools = (pools: ReadonlyMap<string, readonly Pooled[]>) => new Map([...pools].map(([tag, posts]) => [tag, unseen(posts)]));
    const contextPools = mapPools(fixtures.contexts);
    const contextRandomPools = mapPools(fixtures.contextsRandom);
    const baselines: treat.Baselines = new Map([...fixtures.contexts].map(([tag, posts]) => [tag, toBaseline(toStored(posts.slice(0, BASELINE_SAMPLE)))]));
    const likedIds = new Set(raw.filter(isLiked).map((post) => post.postId));
    const neverRated = served.filter((row) => !ratedIds.has(row.post_id));
    const skipped: treat.Skipped[] = neverRated.flatMap((row) => {
      const tags = fixtures.served.get(row.post_id) ?? row.tags;

      return tags ? [{ postId: row.post_id, at: row.served_at, tags: tags.map(({ name, category }) => ({ name, category })) }] : [];
    });
    const freshServed = (ids: readonly string[]): ServedPost[] =>
      ids.flatMap((id) => {
        const tags = fixtures.served.get(id);

        return tags ? [{ post: { id, score: 0, tags: tags.map((tag) => Object.assign({}, tag, { postCount: null })) }, fold: foldOf(id) }] : [];
      });
    const servedLiked = freshServed([...servedIds].filter((id) => likedIds.has(id)));
    const servedNever = freshServed(neverRated.map((row) => row.post_id));
    const neutral = unseen(fixtures.neutral);
    const neutralRandom = unseen(fixtures.neutralRandom);
    const likedCount = likedIds.size;
    const poolSize = (pools: ReadonlyMap<string, readonly Pooled[]>) => [...pools.values()].reduce((sum, posts) => sum + posts.length, 0);

    process.stdout.write(
      `\n== ${api.name} == half ${half}\nAccount ${account.data.username ?? account.data.account_id}: ${raw.length} rated Posts with tags (${likedCount} liked, ${raw.length - likedCount} disliked).\n` +
        `Fixtures: newest neutral pool ${neutral.length} Posts (${fixtures.neutral.length} fetched), random neutral pool ${neutralRandom.length} (${fixtures.neutralRandom.length} fetched), ` +
        `${fixtures.contexts.size} context pools (${poolSize(contextPools)} Posts after excluding rated and served; ${[...contexts.values()].filter((kind) => kind === "character").length} characters, ${[...contexts.values()].filter((kind) => kind === "copyright").length} copyrights), ` +
        `${fixtures.contextsRandom.size} random context pools (${poolSize(contextRandomPools)} Posts), baselines from the first ${BASELINE_SAMPLE} Posts of each newest pool.\n` +
        `Served: ${servedIds.size} Posts, ${neverRated.length} never rated (${skipped.length} with tags for training, ${servedNever.length} with fresh tags), ${servedLiked.length} liked with fresh tags (${servedLiked.filter((entry) => inHalf("dev", entry.post.id)).length} dev, ${servedLiked.filter((entry) => inHalf("test", entry.post.id)).length} test).\n` +
        `Held-out liked Posts with a context: ${held.filter((entry) => entry.context).length} (${held.filter((entry) => entry.context?.kind === "character").length} character, ${held.filter((entry) => entry.context?.kind === "copyright").length} copyright).\n`
    );

    if (neutral.length < 30 || raw.length === 0) {
      process.stdout.write("Too little data to evaluate.\n");

      return;
    }

    const wanted = values.variants ? new Set(["control", ...values.variants.split(",").map((name) => name.trim())]) : null;
    const variants = VARIANTS.filter((variant) => !wanted || wanted.has(variant.name));
    const data: Data = { raw, categories, held, half, neutral, neutralRandom, contextPools, contextRandomPools, servedLiked, servedNever, env: { now: new Date(), counts, baselines, skipped } };
    const { results, equivalence: equivalenceResult } = await evaluate(data, variants, Number(values.workers));

    report(results, equivalenceResult, data);

    const stamp = new Date().toISOString().replaceAll(":", "-");
    const out = path.join(ROOT, "results", `${stamp}-${api.name}.json`);

    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, JSON.stringify({ source: api.name, account: account.data.username, at: new Date().toISOString(), args: values, half, defaultConfig: treat.DEFAULT_CONFIG, counts: { rated: raw.length, liked: likedCount, neutral: neutral.length, neutralRandom: neutralRandom.length, contexts: fixtures.contexts.size, randomContexts: fixtures.contextsRandom.size, served: servedIds.size, skipped: skipped.length, servedLiked: servedLiked.length, servedNever: servedNever.length }, equivalence: equivalenceResult, variants: results }, null, 2));
    process.stdout.write(`\nResults: ${out}\n`);
    await servedPicks(pool, account.data.account_id, api.name);
  } finally {
    await pool.end();
  }
}

if (isMainThread) {
  void main();
} else {
  let shared: Data | null = null;

  parentPort?.on("message", (message: Data | Task) => {
    if (!("variant" in message)) {
      shared = message;

      return;
    }

    const variant = VARIANTS.find((candidate) => candidate.name === message.variant);

    if (shared && variant) {
      // oxlint-disable-next-line unicorn/require-post-message-target-origin
      parentPort?.postMessage(leaveOneOut(variant, shared, message.keepTrace, message.indices));
    }
  });
}
