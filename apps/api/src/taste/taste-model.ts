import { sumBy, uniq } from "es-toolkit";
import { RISING_DAYS } from "@unibooru/schemas";
import type {
  Post,
  TagCategory,
  TasteAffinity,
  TasteGroup,
  TastePair,
  TasteTag,
} from "@unibooru/schemas";

/** Everything that tunes the model, in one place so an offline run can compare settings with the same code the feed runs. */
export type TasteConfig = {
  /** What a Post is worth: a Favorite and an up Vote add, a down Vote subtracts. */
  favoriteWeight: number;
  upWeight: number;
  downWeight: number;
  /** Pseudo-observations pulling a tag seen on few Posts toward neutral. */
  shrink: number;
  /**
   * A down Vote says something on the Post is unwanted, not which tag. A tag the Account already likes takes
   * `1 / (1 + dislikeForgiveness * affinity)` of the blame, so one bad image does not sour an artist they love.
   */
  dislikeForgiveness: number;
  /** How much a tag pair the Account likes (or dislikes) adds to a Post's score, like a tag does. */
  pairWeight: number;
  /**
   * Share of its two tags' average a pair is measured against. 0: a pair liked often counts in full, even when each
   * tag is liked already. 1: only what the pair adds beyond its tags counts.
   */
  pairBaseline: number;
  /** A pair seen on fewer rated Posts than this teaches nothing: a single image is not a combination. */
  minPairPosts: number;
  /** How much a tag of each category says about taste. Meta tags (`highres`, `tagme`) say almost nothing. */
  categoryWeight: Readonly<Record<TagCategory, number>>;
  /** A disliked artist, character or copyright at or below this removes a Post outright. */
  vetoAffinity: number;
  /** Each artist already in the page costs the next Post by that artist this much, so one artist cannot fill it. */
  repeatPenalty: number;
  /** The same for a Post's main theme (its strongest liked character or copyright), so a few new likes cannot fill the page. */
  themePenalty: number;
  /** Every Nth slot of a page goes to an exploration pick. */
  exploreEvery: number;
  /** A rating loses half its weight this many days after it was made. Null: ratings never age. */
  halfLifeDays: number | null;
  /** Ratings never fall below this share of their weight, so old taste fades but does not vanish. */
  decayFloor: number;
  /** Liked Posts a character or copyright needs before the model learns what the Account likes about it. */
  contextMinPosts: number;
  /** A baseline read from fewer Posts than this is ignored: its shares are too coarse to compare against. */
  minBaselinePosts: number;
  /** Pseudo-Posts pulling a context's liked share of a tag toward the tag's baseline share, so few likes claim little. */
  contextPrior: number;
  /** General tags kept per context, the ones whose liked share differs most from the baseline. */
  contextTags: number;
  /** Weight of the context term in a Post's score. 0 turns contexts off for scoring. */
  contextWeight: number;
  /** Weight of a Post the feed showed and the Account did not rate, usually negative. 0 ignores skipped Posts. */
  skipWeight: number;
};

export const DEFAULT_CONFIG: TasteConfig = {
  favoriteWeight: 2,
  upWeight: 1,
  downWeight: -1,
  dislikeForgiveness: 3,
  pairWeight: 0.6,
  pairBaseline: 0,
  minPairPosts: 3,
  // Six, so a tag takes about ten ratings to reach full strength: three likes in a new theme do not outrank years of another.
  shrink: 6,
  categoryWeight: {
    artist: 1.5,
    character: 1.2,
    copyright: 1,
    general: 0.8,
    meta: 0.1,
  },
  // Five down Votes on a tag nobody liked reach about -0.23 and four about -0.2, so this takes five.
  vetoAffinity: -0.22,
  repeatPenalty: 0.3,
  themePenalty: 0.12,
  exploreEvery: 10,
  halfLifeDays: 180,
  decayFloor: 0.25,
  contextMinPosts: 5,
  minBaselinePosts: 20,
  contextPrior: 8,
  contextTags: 40,
  contextWeight: 0.4,
  skipWeight: 0,
};

/** Tags on nearly every Post: they would top every list and rank nothing. */
const GENERIC_TAGS: ReadonlySet<string> = new Set([
  "1girl",
  "1boy",
  "solo",
  "2girls",
  "multiple_girls",
  "multiple_boys",
  "looking_at_viewer",
  "simple_background",
  "white_background",
  "breasts",
  "long_hair",
  "short_hair",
]);

const VETO_CATEGORIES: ReadonlySet<TagCategory> = new Set(["artist", "character", "copyright"]);

/** A Post the Account rated, as stored: its Favorite and Vote, when, and the tags it had. */
export type Rated = {
  postId: string;
  favorite: 0 | 1;
  vote: -1 | 0 | 1;
  /** The down Vote said "low quality": it says nothing about taste, so it teaches no tag. */
  quality: boolean;
  /** When the Account last rated it. Null counts as now. */
  at: Date | null;
  tags: readonly TasteTag[];
};

export type Affinity = TasteAffinity;

/** How often each tag is on a context's Posts on the Source, read from a plain search for the context's tag. */
export type Baseline = {
  /** Posts the sample held. */
  posts: number;
  /** Share of those Posts carrying each tag, 0 to 1. A tag absent here was on none of them. */
  share: ReadonlyMap<string, number>;
};

/** Keyed by the context tag's name. */
export type Baselines = ReadonlyMap<string, Baseline>;

/** A Post the feed showed the Account, which it looked at and did not rate. */
export type Skipped = {
  postId: string;
  at: Date | null;
  tags: readonly TasteTag[];
};

/** What the Account likes about one character or copyright beyond what that tag's Posts usually carry. */
export type Context = {
  tag: TasteTag;
  /** Liked Posts carrying the tag. */
  posts: number;
  /** Per general tag kept: log-likelihood ratio of the liked share against the baseline when the tag is present on a Post, and when it is absent. */
  present: ReadonlyMap<string, number>;
  absent: ReadonlyMap<string, number>;
  /** Liked Posts of this context carrying each kept tag, for the profile's combinations. */
  count: ReadonlyMap<string, number>;
};

/** `strength` is the pair's affinity, like a tag's, less `pairBaseline` of its two tags' average. */
export type Pair = { a: string; b: string; strength: number; posts: number };

export const pairKey = (a: string, b: string): string =>
  a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;

/** Only a Post's strongest tags are paired, so a long tag list does not make hundreds of pairs. */
const PAIR_TAGS = 10;

export type TasteModel = {
  liked: number;
  disliked: number;
  affinities: ReadonlyMap<string, Affinity>;
  /** The liked Posts' tags, which searches are built from. */
  seeds: readonly { tags: readonly TasteTag[]; weight: number }[];
  /** Tag pairs the Account likes (or dislikes) more than their two tags explain, by `pairKey`. */
  pairs: ReadonlyMap<string, Pair>;
  /** How informative a tag is, 0 to 1, from how many Posts carry it on the Source. A tag absent here counts 1. */
  rarity: ReadonlyMap<string, number>;
  /** Characters and copyrights liked on enough Posts, with a baseline, by tag name. */
  contexts: ReadonlyMap<string, Context>;
  config: TasteConfig;
};

export const isUsableTag = (tag: TasteTag): boolean =>
  tag.category !== "meta" && !GENERIC_TAGS.has(tag.name);

/** Net weight of a rating before it ages. A "low quality" down Vote counts 0. */
export function weightOf(
  rated: Pick<Rated, "favorite" | "vote" | "quality">,
  config: TasteConfig = DEFAULT_CONFIG
): number {
  const vote =
    rated.vote === 1
      ? config.upWeight
      : rated.vote === -1 && !rated.quality
        ? config.downWeight
        : 0;

  return (rated.favorite === 1 ? config.favoriteWeight : 0) + vote;
}

const DAY_MS = 86_400_000;

/** Share of its weight a rating still has: halves every `halfLifeDays`, never below `decayFloor`. */
export function decayOf(at: Date | null, now: Date, config: TasteConfig = DEFAULT_CONFIG): number {
  if (config.halfLifeDays === null || at === null) {
    return 1;
  }

  const days = Math.max(0, (now.getTime() - at.getTime()) / DAY_MS);

  return Math.max(config.decayFloor, 0.5 ** (days / config.halfLifeDays));
}

/**
 * Gives each tag the category the Source's own Tag catalog states, where it states one other than `general`. The
 * snapshot a rating kept can carry `general` for a tag the Source did not type on that Post, so the catalog, which
 * types every tag it knows, wins; a tag it does not know keeps what the Post carried.
 */
export function withCatalogCategories(
  rated: readonly Rated[],
  categories: Readonly<Record<string, TagCategory>>
): Rated[] {
  return rated.map((post) => ({
    ...post,
    tags: post.tags.map(({ name, category }) => {
      const stated = categories[name];

      return {
        name,
        category: stated && stated !== "general" ? stated : category,
      };
    }),
  }));
}

/**
 * One category per tag name across every rated Post. A Source that does not type a tag on some Posts files it as
 * `general`, so the same character reads "character" on one Post and "general" on another. Any typed reading beats
 * `general`, and between typed readings the commoner wins.
 */
export function withUnifiedCategories(rated: readonly Rated[]): Rated[] {
  const seen = new Map<string, Map<TagCategory, number>>();

  for (const post of rated) {
    for (const { name, category } of post.tags) {
      const counts = seen.get(name) ?? new Map<TagCategory, number>();

      counts.set(category, (counts.get(category) ?? 0) + 1);
      seen.set(name, counts);
    }
  }

  const resolved = new Map<string, TagCategory>();

  for (const [name, counts] of seen) {
    const typed = [...counts]
      .filter(([category]) => category !== "general")
      .toSorted((a, b) => b[1] - a[1]);

    resolved.set(name, typed[0]?.[0] ?? "general");
  }

  return rated.map((post) => ({
    ...post,
    tags: post.tags.map(({ name }) => ({
      name,
      category: resolved.get(name) ?? "general",
    })),
  }));
}

/**
 * Per tag: the summed, aged weight of the rated Posts that carry it, over how many there are plus a prior. A tag on
 * three liked Posts beats one on a single liked Post, and a tag on liked and disliked Posts lands near 0.
 */
export function buildModel(
  unified: readonly Rated[],
  {
    config = DEFAULT_CONFIG,
    now = new Date(),
    baselines = new Map(),
    skipped = [],
  }: {
    config?: TasteConfig;
    now?: Date;
    baselines?: Baselines;
    skipped?: readonly Skipped[];
  } = {}
): TasteModel {
  const rated = withUnifiedCategories(unified);
  const sums = new Map<string, { tag: TasteTag; sum: number; posts: number }>();
  const seeds: { tags: readonly TasteTag[]; weight: number }[] = [];
  const weighed: { tags: TasteTag[]; weight: number }[] = [];
  const likedTags: (readonly TasteTag[])[] = [];
  let liked = 0;
  let disliked = 0;

  const add = (post: Rated, weight: number, blame: (name: string) => number) => {
    const usable = post.tags.filter(isUsableTag);

    for (const name of new Set(usable.map((t) => t.name))) {
      const category = usable.find((t) => t.name === name)?.category ?? "general";
      const entry = sums.get(name) ?? {
        tag: { name, category },
        sum: 0,
        posts: 0,
      };
      entry.sum += weight * blame(name);
      entry.posts += 1;
      sums.set(name, entry);
    }
  };

  // Likes first: how much a disliked Post's tags are blamed depends on how much the Account likes each of them.
  const counted: { post: Rated; weight: number }[] = [];

  for (const post of rated) {
    const raw = weightOf(post, config);

    if (raw === 0) {
      continue;
    }

    const weight = raw * decayOf(post.at, now, config);

    counted.push({ post, weight });

    if (raw > 0) {
      liked += 1;
      seeds.push({ tags: post.tags, weight });
      likedTags.push(post.tags);
      add(post, weight, () => 1);
    } else {
      disliked += 1;
    }
  }

  const liking = (name: string) => {
    const entry = sums.get(name);

    return entry ? Math.max(0, affinityOf(entry.sum, entry.posts, config)) : 0;
  };

  for (const { post, weight } of counted) {
    if (weight < 0) {
      add(post, weight, (name) => 1 / (1 + config.dislikeForgiveness * liking(name)));
    }
  }

  // What each tag had from rated Posts alone, so skipped Posts can lower it but never alone push it into a veto.
  const ratedOnly = new Map<string, number>();

  if (config.skipWeight !== 0) {
    for (const [name, { sum, posts }] of sums) {
      ratedOnly.set(name, affinityOf(sum, posts, config));
    }

    for (const { at, tags } of skipped) {
      const usable = tags.filter(isUsableTag);
      const credit = config.skipWeight * decayOf(at, now, config);

      for (const name of new Set(usable.map((t) => t.name))) {
        const category = usable.find((t) => t.name === name)?.category ?? "general";
        const entry = sums.get(name) ?? {
          tag: { name, category },
          sum: 0,
          posts: 0,
        };

        entry.sum += credit;
        entry.posts += 1;
        sums.set(name, entry);
      }
    }
  }

  const affinities = new Map<string, Affinity>();

  for (const [name, { tag, sum, posts }] of sums) {
    let affinity = affinityOf(sum, posts, config);
    const before = ratedOnly.get(name) ?? 0;

    if (config.skipWeight !== 0 && VETO_CATEGORIES.has(tag.category)) {
      affinity = Math.max(affinity, Math.min(before, config.vetoAffinity + VETO_MARGIN));
    }

    affinities.set(name, { name, category: tag.category, affinity, posts });
  }

  for (const { post, weight } of counted) {
    weighed.push({ tags: post.tags.filter(isUsableTag), weight });
  }

  return {
    liked,
    disliked,
    affinities,
    seeds,
    pairs: learnPairs(weighed, sums, config),
    rarity: new Map(),
    contexts: buildContexts(likedTags, baselines, config),
    config,
  };
}

/** Skipped Posts may lower a disliked-by-skipping tag to just above the veto line, never past it. */
const VETO_MARGIN = 1e-6;

const isContextCategory = (category: TagCategory): boolean =>
  category === "character" || category === "copyright";

/** Tags with a baseline share at least this common are candidates even when no liked Post carries them, so their absence can be learned. */
const COMMON_SHARE = 0.1;

/**
 * Per character or copyright liked on enough Posts and with a baseline: for each general tag, how far the share of
 * liked Posts carrying it sits from the share the context's Posts carry on the Source (a log ratio, present and absent),
 * pulled toward the baseline by `contextPrior` pseudo-Posts. The `contextTags` with the largest change are kept.
 */
function buildContexts(
  likedTags: readonly (readonly TasteTag[])[],
  baselines: Baselines,
  config: TasteConfig
): Map<string, Context> {
  const carried = new Map<string, { tag: TasteTag; posts: Set<string>[] }>();
  const notGeneral = new Set<string>();

  for (const tags of likedTags) {
    const general = new Set<string>();

    for (const t of tags) {
      if (t.category !== "general") {
        notGeneral.add(t.name);
      } else if (isUsableTag(t)) {
        general.add(t.name);
      }
    }

    for (const t of tags) {
      if (isContextCategory(t.category) && isUsableTag(t)) {
        const entry = carried.get(t.name) ?? { tag: t, posts: [] };

        entry.posts.push(general);
        carried.set(t.name, entry);
      }
    }
  }

  const contexts = new Map<string, Context>();

  for (const [name, { tag, posts }] of carried) {
    const baseline = baselines.get(name);

    if (
      !baseline ||
      baseline.posts < config.minBaselinePosts ||
      posts.length < config.contextMinPosts
    ) {
      continue;
    }

    const floor = 0.5 / baseline.posts;
    const clamp = (x: number) => Math.min(1 - floor, Math.max(floor, x));
    const counts = new Map<string, number>();

    for (const general of posts) {
      for (const t of general) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }

    for (const [t, share] of baseline.share) {
      if (share >= COMMON_SHARE && !counts.has(t) && !notGeneral.has(t) && !GENERIC_TAGS.has(t)) {
        counts.set(t, 0);
      }
    }

    const scored: {
      name: string;
      count: number;
      present: number;
      absent: number;
    }[] = [];

    for (const [t, count] of counts) {
      const b = clamp(baseline.share.get(t) ?? 0);
      const o = clamp((count + config.contextPrior * b) / (posts.length + config.contextPrior));
      const present = Math.log(o / b);
      const absent = Math.log((1 - o) / (1 - b));

      if (Number.isFinite(present) && Number.isFinite(absent)) {
        scored.push({ name: t, count, present, absent });
      }
    }

    const kept = scored
      .toSorted((x, y) => Math.abs(y.present) - Math.abs(x.present) || (x.name < y.name ? -1 : 1))
      .slice(0, config.contextTags);

    contexts.set(name, {
      tag,
      posts: posts.length,
      present: new Map(kept.map((k) => [k.name, k.present])),
      absent: new Map(kept.map((k) => [k.name, k.absent])),
      count: new Map(kept.map((k) => [k.name, k.count])),
    });
  }

  return contexts;
}

/** The context a Post belongs to: its character liked on most Posts, else its copyright liked on most. Null when it has none. */
function contextOf(model: TasteModel, tags: readonly TasteTag[]): Context | null {
  let best: Context | null = null;

  for (const group of ["character", "copyright"] as const) {
    for (const { name, category } of tags) {
      const context = category === group ? model.contexts.get(name) : undefined;

      if (context && (best === null || context.posts > best.posts)) {
        best = context;
      }
    }

    if (best) {
      return best;
    }
  }

  return best;
}

/** The context's tags liked more than its Posts usually carry them, on at least two liked Posts, strongest first. */
const likedIn = (context: Context) =>
  [...context.present]
    .filter(([name, present]) => present > 0 && (context.count.get(name) ?? 0) >= 2)
    .map(([name, present]) => ({
      name,
      present,
      count: context.count.get(name) ?? 0,
    }))
    .toSorted((a, b) => b.present - a.present);

/** A tag's affinity from its summed, aged weight over `posts` rated Posts. Scaled so a tag on every Post a Favorite and an up Vote rated sits near 1.5. */
const affinityOf = (sum: number, posts: number, config: TasteConfig): number =>
  (sum / (posts + config.shrink) / (config.favoriteWeight + config.upWeight)) * 1.5;

/**
 * Which tag pairs the Account likes. Each rated Post pairs its strongest tags, so a combination liked on many Posts
 * builds up evidence the way a tag does. A pair's average weight, less `pairBaseline` of its tags' average, is its
 * strength, trusted more the more Posts show it. Pairs on too
 * few Posts are dropped, so one image never makes a combination.
 */
function learnPairs(
  posts: readonly { tags: readonly TasteTag[]; weight: number }[],
  singles: ReadonlyMap<string, { tag: TasteTag; sum: number; posts: number }>,
  config: TasteConfig
): Map<string, Pair> {
  const sums = new Map<string, { a: string; b: string; sum: number; posts: number }>();
  const mean = (name: string) => {
    const entry = singles.get(name);

    return entry && entry.posts > 0 ? entry.sum / entry.posts : 0;
  };
  const pull = (name: string) => {
    const entry = singles.get(name);

    return entry
      ? Math.abs(mean(name)) * Math.sqrt(entry.posts) * config.categoryWeight[entry.tag.category]
      : 0;
  };

  for (const { tags, weight } of posts) {
    const names = uniq(tags.map((t) => t.name))
      .filter((name) => singles.has(name))
      .toSorted((x, y) => pull(y) - pull(x))
      .slice(0, PAIR_TAGS);

    for (const [i, first] of names.entries()) {
      for (const second of names.slice(i + 1)) {
        const key = pairKey(first, second);
        const entry = sums.get(key) ?? {
          a: first,
          b: second,
          sum: 0,
          posts: 0,
        };

        entry.sum += weight;
        entry.posts += 1;
        sums.set(key, entry);
      }
    }
  }

  const pairs = new Map<string, Pair>();

  for (const [key, { a, b, sum, posts: count }] of sums) {
    if (count < config.minPairPosts) {
      continue;
    }

    // Compared as plain averages: shrinking a pair seen on few Posts harder than its tags would make every pair look worse than its parts.
    const strength =
      ((sum / count - (config.pairBaseline * (mean(a) + mean(b))) / 2) /
        (config.favoriteWeight + config.upWeight)) *
      1.5 *
      (count / (count + config.shrink));

    if (Math.abs(strength) >= 0.05) {
      pairs.set(key, { a, b, strength, posts: count });
    }
  }

  return pairs;
}

/** Posts on the Source a tag has, as a number of a typical large booru, for turning a tag's count into how informative it is. */
const NOMINAL_CATALOG = 10_000_000;
export const RARITY_FLOOR = 0.15;

/** 1 for a tag on a handful of Posts, down to `RARITY_FLOOR` for one on a large share of the Source. */
export function rarityOf(postCount: number): number {
  if (postCount <= 1) {
    return 1;
  }

  return Math.min(
    1,
    Math.max(RARITY_FLOOR, Math.log(NOMINAL_CATALOG / postCount) / Math.log(NOMINAL_CATALOG))
  );
}

/** The same model with tag rarity applied. `counts` are Posts per tag name on the Source; tags it lacks stay at 1. */
export function withRarity(
  model: TasteModel,
  counts: Readonly<Record<string, number>>
): TasteModel {
  const rarity = new Map<string, number>();

  for (const name of model.affinities.keys()) {
    const count = counts[name];

    if (count !== undefined) {
      rarity.set(name, rarityOf(count));
    }
  }

  return { ...model, rarity };
}

/** A pair of rare tags says more than a pair of common ones: the geometric mean of the two tags' rarity. */
const pairRarity = (model: TasteModel, pair: Pair): number =>
  Math.sqrt((model.rarity.get(pair.a) ?? 1) * (model.rarity.get(pair.b) ?? 1));

const pairContribution = (model: TasteModel, pair: Pair): number =>
  model.config.pairWeight * pair.strength * pairRarity(model, pair);

const contribution = (model: TasteModel, affinity: Affinity) =>
  model.config.categoryWeight[affinity.category] *
  affinity.affinity *
  (model.rarity.get(affinity.name) ?? 1);

/** What the Post's context says about its tags: each kept tag's log ratio when the Post has it, when not, over the square root of how many. */
function contextTerm(model: TasteModel, tags: readonly TasteTag[]): number {
  const context = contextOf(model, tags);

  if (!context || context.present.size === 0) {
    return 0;
  }

  const on = new Set(tags.map((t) => t.name));
  let sum = 0;

  for (const [name, present] of context.present) {
    sum += on.has(name) ? present : (context.absent.get(name) ?? 0);
  }

  return sum / Math.sqrt(context.present.size);
}

export type Scored = { score: number; vetoed: boolean; because: string[] };

/** How well a Post fits the model. Evidence from many tags is damped (square root) so a long tag list does not win by length. */
export function scorePost(model: TasteModel, post: Pick<Post, "tags" | "score">): Scored {
  let total = 0;
  let known = 0;
  let vetoed = false;
  const positives: { name: string; value: number }[] = [];

  for (const tag of post.tags) {
    const affinity = model.affinities.get(tag.name);

    if (!affinity) {
      continue;
    }

    known += 1;
    total += contribution(model, affinity);

    if (affinity.affinity <= model.config.vetoAffinity && VETO_CATEGORIES.has(affinity.category)) {
      vetoed = true;
    }

    if (affinity.affinity > 0) {
      positives.push({ name: tag.name, value: contribution(model, affinity) });
    }
  }

  if (model.pairs.size > 0) {
    const names = post.tags.filter((t) => model.affinities.has(t.name)).map((t) => t.name);

    for (const [i, first] of names.entries()) {
      for (const second of names.slice(i + 1)) {
        const pair = model.pairs.get(pairKey(first, second));

        if (pair) {
          total += pairContribution(model, pair);
        }
      }
    }
  }

  let fit = known === 0 ? 0 : total / Math.sqrt(known);

  if (model.config.contextWeight !== 0 && model.contexts.size > 0) {
    fit += model.config.contextWeight * contextTerm(model, post.tags);
  }

  const quality = Math.log10(1 + Math.max(0, post.score)) * 0.08;

  return {
    score: fit + (fit > 0 ? quality : 0),
    vetoed,
    because: positives
      .toSorted((a, b) => b.value - a.value)
      .slice(0, 3)
      .map((entry) => entry.name),
  };
}

export type Candidate = { post: Post; explore: boolean };
export type Ranked = { post: Post; because: string[]; explore: boolean };

const artistsOf = (post: Post) =>
  post.tags.filter((tag) => tag.category === "artist").map((tag) => tag.name);

/** What a Post is mostly about to this Account: its liked character or copyright tag that weighs most. Null when it has none. */
function themeOf(model: TasteModel, post: Post): string | null {
  let best: string | null = null;
  let bestValue = 0;

  for (const tag of post.tags) {
    const affinity = model.affinities.get(tag.name);

    if (
      !affinity ||
      affinity.affinity <= 0 ||
      (affinity.category !== "character" && affinity.category !== "copyright")
    ) {
      continue;
    }

    const value = contribution(model, affinity);

    if (value > bestValue) {
      best = tag.name;
      bestValue = value;
    }
  }

  return best;
}

/**
 * Orders candidates for the page: the best fits first, an artist's repeats pushed down, and every
 * `exploreEvery`th slot given to the best exploration pick, which only has to be free of anything the Account dislikes.
 */
export function rank(model: TasteModel, candidates: readonly Candidate[]): Ranked[] {
  const exploit: (Ranked & { score: number; theme: string | null })[] = [];
  const explore: (Ranked & { score: number })[] = [];
  const seen = new Set<string>();

  for (const candidate of candidates) {
    if (seen.has(candidate.post.id)) {
      continue;
    }

    seen.add(candidate.post.id);

    const { score, vetoed, because } = scorePost(model, candidate.post);

    if (vetoed || score < 0) {
      continue;
    }

    if (candidate.explore) {
      explore.push({
        post: candidate.post,
        because,
        explore: true,
        score: score + Math.log10(1 + Math.max(0, candidate.post.score)) * 0.3,
      });
    } else if (score > 0) {
      exploit.push({
        post: candidate.post,
        because,
        explore: false,
        score,
        theme: themeOf(model, candidate.post),
      });
    }
  }

  const out: Ranked[] = [];
  const artistCounts = new Map<string, number>();
  const themeCounts = new Map<string, number>();
  const pool = [...exploit];
  const picks = explore.toSorted((a, b) => b.score - a.score);

  while (pool.length > 0 || picks.length > 0) {
    const exploring = (out.length + 1) % model.config.exploreEvery === 0 && picks.length > 0;

    if (exploring) {
      const [pick] = picks.splice(0, 1);

      if (pick) {
        out.push({ post: pick.post, because: pick.because, explore: true });
      }

      continue;
    }

    if (pool.length === 0) {
      // Out of fits: what is left of the exploration picks follows.
      out.push(...picks.splice(0).map(({ score: _score, ...rest }) => rest));
      break;
    }

    let best = 0;
    let bestValue = -Infinity;

    for (const [index, entry] of pool.entries()) {
      const repeats = sumBy(artistsOf(entry.post), (name) => artistCounts.get(name) ?? 0);
      const themed = entry.theme === null ? 0 : (themeCounts.get(entry.theme) ?? 0);
      const value =
        entry.score - model.config.repeatPenalty * repeats - model.config.themePenalty * themed;

      if (value > bestValue) {
        best = index;
        bestValue = value;
      }
    }

    const [chosen] = pool.splice(best, 1);

    if (chosen) {
      for (const name of artistsOf(chosen.post)) {
        artistCounts.set(name, (artistCounts.get(name) ?? 0) + 1);
      }

      if (chosen.theme !== null) {
        themeCounts.set(chosen.theme, (themeCounts.get(chosen.theme) ?? 0) + 1);
      }

      out.push({ post: chosen.post, because: chosen.because, explore: false });
    }
  }

  return out;
}

export type PlannedQuery = { q: string; explore: boolean };

export const EXPLOIT_QUERIES = 6;
export const BROAD_QUERIES = 2;
/** Searches for two tags the Account likes together, rarer pairs favored. */
export const PAIR_QUERIES = 2;
export const EXPLORE_TAGS = 2;
/** More tags than this and a search is too narrow to find anything, whatever the Source allows. */
export const MAX_QUERY_TAGS = 4;

/** Picks `count` items by weight without replacement. `random` returns [0, 1). */
function sampleWeighted<T>(
  items: readonly T[],
  weight: (item: T) => number,
  count: number,
  random: () => number
): T[] {
  const pool = items.map((item) => ({
    item,
    weight: Math.max(weight(item), 1e-6),
  }));
  const picked: T[] = [];

  while (picked.length < count && pool.length > 0) {
    const total = sumBy(pool, (entry) => entry.weight);
    let target = random() * total;
    let index = pool.findIndex((entry) => (target -= entry.weight) <= 0);

    if (index === -1) {
      index = pool.length - 1;
    }

    const [entry] = pool.splice(index, 1);

    if (entry) {
      picked.push(entry.item);
    }
  }

  return picked;
}

/**
 * What to ask the Source. `maxTags` is how many tags one search can carry for this reader and Source, safe mode's
 * share already taken out. Each search is built from tags of one Post the Account liked, so the combination is known to
 * exist: with room for several tags that is a narrow, on-taste search, with room for one it is the Post's strongest tag.
 * Broad single-tag searches and a few rarely seen liked tags (exploration) are added on top. Each refresh draws anew.
 */
export function planQueries(
  model: TasteModel,
  maxTags: number,
  random: () => number
): PlannedQuery[] {
  const width = Math.max(1, Math.min(maxTags, MAX_QUERY_TAGS));
  const positive = [...model.affinities.values()].filter((a) => a.affinity > 0);
  const queries = new Map<string, boolean>();
  const add = (q: string, explore: boolean) => {
    if (q && !queries.has(q)) {
      queries.set(q, explore);
    }
  };

  for (const post of sampleWeighted(model.seeds, (seed) => seed.weight, EXPLOIT_QUERIES, random)) {
    const tags = post.tags
      .map((tag) => model.affinities.get(tag.name))
      .filter((a): a is Affinity => a !== undefined && a.affinity > 0);

    add(
      sampleWeighted(tags, (a) => contribution(model, a) * Math.sqrt(a.posts), width, random)
        .map((a) => a.name)
        .join(" "),
      false
    );
  }

  const strong = positive.filter(
    (a) => a.category !== "meta" && (a.category !== "general" || a.posts >= 2)
  );

  if (width > 1) {
    for (const a of sampleWeighted(
      strong,
      (t) => contribution(model, t) * Math.sqrt(t.posts),
      BROAD_QUERIES,
      random
    )) {
      add(a.name, false);
    }
  }

  if (width > 1) {
    const together = [...model.pairs.values()].filter((pair) => pair.strength > 0);

    for (const pair of sampleWeighted(
      together,
      (p) => p.strength * pairRarity(model, p) * Math.sqrt(p.posts),
      PAIR_QUERIES,
      random
    )) {
      add(`${pair.a} ${pair.b}`, false);
    }
  }

  const chosen = new Set(queries.keys());

  for (const a of sampleWeighted(
    positive.filter((t) => t.posts <= 2 && !chosen.has(t.name)),
    () => 1,
    EXPLORE_TAGS,
    random
  )) {
    add(a.name, true);
  }

  return [...queries].map(([q, explore]) => ({ q, explore }));
}

const plain = ({ name, category, affinity, posts }: Affinity): TasteAffinity => ({
  name,
  category,
  affinity,
  posts,
});

/** The most-liked and most-disliked tags, for the profile page: best first, one list per direction. */
export function summarize(
  model: TasteModel,
  take: number
): { likes: TasteAffinity[]; dislikes: TasteAffinity[] } {
  const all = [...model.affinities.values()].filter((a) => a.category !== "meta");
  const byStrength = (a: Affinity, b: Affinity) =>
    Math.abs(contribution(model, b)) - Math.abs(contribution(model, a));

  return {
    likes: all
      .filter((a) => a.affinity > 0.05)
      .toSorted(byStrength)
      .slice(0, take)
      .map(plain),
    dislikes: all
      .filter((a) => a.affinity < -0.05)
      .toSorted(byStrength)
      .slice(0, take)
      .map(plain),
  };
}

/** A voice actor's tag ends like this, and the Sources file it with the artists. */
const VOICE_ACTOR_SUFFIX = "_(voice_actor)";

const isVoiceActor = (a: Affinity): boolean =>
  a.category === "artist" && a.name.endsWith(VOICE_ACTOR_SUFFIX);

/**
 * The most-liked tags of each category the profile page reads, strongest first. Voice actors are told apart from the
 * artists by their tag's ending and listed on their own.
 */
export function leaders(
  model: TasteModel,
  take: number
): Record<TasteGroup | "voiceActor", TasteAffinity[]> {
  const liked = [...model.affinities.values()].filter((a) => a.affinity > 0.05);
  const byStrength = (a: Affinity, b: Affinity) => contribution(model, b) - contribution(model, a);
  const top = (keep: (a: Affinity) => boolean) =>
    liked.filter(keep).toSorted(byStrength).slice(0, take).map(plain);
  const of = (group: TasteGroup) => top((a) => a.category === group && !isVoiceActor(a));

  return {
    artist: of("artist"),
    voiceActor: top(isVoiceActor),
    character: of("character"),
    copyright: of("copyright"),
    general: of("general"),
  };
}

/** The combinations liked more than their tags explain, strongest first, with the Posts that carry them. */
export function signaturePairs(model: TasteModel, take: number): TastePair[] {
  const ref = (name: string): TasteTag | null => {
    const found = model.affinities.get(name);

    return found && found.category !== "meta" ? { name, category: found.category } : null;
  };

  return [...model.pairs.values()]
    .filter((pair) => pair.strength > 0)
    .toSorted((x, y) => y.strength * Math.sqrt(y.posts) - x.strength * Math.sqrt(x.posts))
    .flatMap((pair) => {
      const [a, b] = [ref(pair.a), ref(pair.b)];

      return a && b ? [{ a, b, posts: pair.posts }] : [];
    })
    .slice(0, take);
}

/** What the Account likes about a character or copyright beyond what its Posts usually carry: (context, tag) pairs, strongest first. */
export function contextPairs(model: TasteModel, take: number): TastePair[] {
  return [...model.contexts.values()]
    .flatMap((context) =>
      likedIn(context).map(({ name, present, count }) => ({
        pair: {
          a: context.tag,
          b: { name, category: "general" as const },
          posts: count,
        },
        strength: present * Math.sqrt(count),
      }))
    )
    .toSorted((x, y) => y.strength - x.strength)
    .slice(0, take)
    .map(({ pair }) => pair);
}

export type TasteInsights = {
  favorites: number;
  upVotes: number;
  since: Date | null;
  recentLiked: number;
  rising: TasteAffinity[];
};

const RISING_MIN_POSTS = 2;
const RISING_MARGIN = 0.15;

/** What the ratings say that the model does not keep: how many of each kind, since when, and what the last weeks leaned into against the history before them. */
export function insightsOf(
  rated: readonly Rated[],
  { now = new Date(), take = 6 }: { now?: Date; take?: number } = {}
): TasteInsights {
  const cutoff = now.getTime() - RISING_DAYS * DAY_MS;
  const isRecent = (post: Rated) => post.at !== null && post.at.getTime() >= cutoff;
  const flat = { config: { ...DEFAULT_CONFIG, halfLifeDays: null }, now };
  const lately = buildModel(rated.filter(isRecent), flat);
  const before = buildModel(
    rated.filter((post) => !isRecent(post)),
    flat
  );
  const dates = rated.flatMap((post) => (post.at ? [post.at.getTime()] : []));

  return {
    favorites: rated.filter((post) => post.favorite === 1).length,
    upVotes: rated.filter((post) => post.vote === 1).length,
    since: dates.length > 0 ? new Date(Math.min(...dates)) : null,
    recentLiked: lately.liked,
    rising: [...lately.affinities.values()]
      .filter((tag) => tag.category !== "meta" && tag.posts >= RISING_MIN_POSTS)
      .filter(
        (tag) => tag.affinity - (before.affinities.get(tag.name)?.affinity ?? 0) > RISING_MARGIN
      )
      .toSorted((a, b) => b.affinity * Math.sqrt(b.posts) - a.affinity * Math.sqrt(a.posts))
      .slice(0, take)
      .map(plain),
  };
}

const FOCUS_TAGS = 10;

/** How the liking splits across the four groups, and how much the ten strongest tags carry of it. */
export function shapeOf(model: TasteModel): {
  mix: Record<TasteGroup, number>;
  focus: number;
} {
  const liked = [...model.affinities.values()]
    .filter((a) => a.affinity > 0.05 && a.category !== "meta")
    .map((a) => ({ category: a.category, value: contribution(model, a) }));
  const total = sumBy(liked, (a) => a.value);
  const share = (group: TasteGroup) =>
    total > 0
      ? sumBy(
          liked.filter((a) => a.category === group),
          (a) => a.value
        ) / total
      : 0;
  const top = liked.toSorted((a, b) => b.value - a.value).slice(0, FOCUS_TAGS);

  return {
    mix: {
      artist: share("artist"),
      character: share("character"),
      copyright: share("copyright"),
      general: share("general"),
    },
    focus: total > 0 ? sumBy(top, (a) => a.value) / total : 0,
  };
}

/** Favorites shown under a name on the profile. */
export const COVERS_PER_NAME = 4;

/**
 * The Favorites that show each tag or pair the profile names, newest first, all carrying every tag. The first is the
 * name's picture, and one not already the picture of another name when there is a choice, so a page of pictures is not
 * one image repeated. `posts` come newest first.
 */
export function pickCovers(
  wanted: readonly { key: string; tags: readonly string[] }[],
  posts: readonly { id: string; tags: ReadonlySet<string> }[],
  perName = COVERS_PER_NAME
): Record<string, string[]> {
  const covers: Record<string, string[]> = {};
  const used = new Set<string>();

  for (const { key, tags } of wanted) {
    const fits = posts.filter((post) => tags.every((tag) => post.tags.has(tag)));
    const first = fits.find((post) => !used.has(post.id)) ?? fits[0];

    if (first) {
      covers[key] = [
        first.id,
        ...fits.filter((post) => post.id !== first.id).map((post) => post.id),
      ].slice(0, perName);
      used.add(first.id);
    }
  }

  return covers;
}
