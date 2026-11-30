// Scores the For You model against an Account's own ratings, one Source at a time (taste is per Source), and counts how served picks were received.
// It reads the database and makes two public requests for the newest Danbooru Posts, a neutral pool to rank against.
// Real tag post counts are not available here, so the "rarity" row uses how common a tag is in that pool as a stand-in.
//
//   pnpm --filter @unibooru/api exec tsx --env-file=../../.env scripts/for-you-eval.ts [username]
//
// Two tests. Leave-one-out hides one liked Post at a time and ranks it among Posts the Account never rated.
// The temporal test trains on the older ratings and ranks the newest liked Posts, which is the one that shows
// whether ageing ratings helps. Both are offline: a better number says the model finds liked Posts, not that
// the live feed feels better.
import { Pool } from "pg";
import { z } from "zod";

import { DEFAULT_CONFIG, buildModel, scorePost, weightOf, withRarity, type Rated, type TasteConfig, type TasteModel } from "../src/taste/taste-model";

const tagSchema = z.object({ name: z.string(), category: z.enum(["artist", "character", "copyright", "meta", "general"]) });
const actionRow = z.object({
  account_id: z.string(),
  post_id: z.string(),
  source: z.string(),
  kind: z.enum(["favorite", "vote"]),
  value: z.number(),
  reason: z.string().nullable(),
  tags: z.array(tagSchema).nullable(),
  updated_at: z.date(),
});
const snapshotRow = z.object({ snapshot: z.object({ id: z.string(), score: z.number(), tags: z.array(tagSchema) }) });

type Pooled = { id: string; score: number; tags: { name: string; category: z.infer<typeof tagSchema>["category"]; postCount: null }[] };

const withCount = (tags: readonly z.infer<typeof tagSchema>[]): Pooled["tags"] => tags.map((tag) => ({ ...tag, postCount: null }));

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
    .filter(([, entry]) => entry.tags !== null && weightOf(entry) !== 0)
    .map(([postId, entry]) => Object.assign({}, entry, { postId, tags: entry.tags ?? [] }));
}

/** Share of the pool a Post outscores; a tie counts half. 1 means it beats everything, 0 nothing. */
function percentile(model: TasteModel, post: Pooled, pool: readonly Pooled[]): number {
  const mine = scorePost(model, post);
  const own = mine.vetoed ? -1 : mine.score;
  let beaten = 0;

  for (const other of pool) {
    const theirs = scorePost(model, other);
    const score = theirs.vetoed ? -1 : theirs.score;

    beaten += own > score ? 1 : own === score ? 0.5 : 0;
  }

  return beaten / pool.length;
}

type Outcome = { n: number; mean: number; top10: number };

const summarize = (values: readonly number[]): Outcome => ({
  n: values.length,
  mean: values.length === 0 ? Number.NaN : values.reduce((sum, v) => sum + v, 0) / values.length,
  top10: values.length === 0 ? Number.NaN : values.filter((v) => v >= 0.9).length / values.length,
});

type Variant = { name: string; config: TasteConfig; proxyRarity?: boolean };

const variants: Variant[] = [
  { name: "default", config: DEFAULT_CONFIG },
  { name: "no ageing", config: { ...DEFAULT_CONFIG, halfLifeDays: null } },
  { name: "half-life 60d", config: { ...DEFAULT_CONFIG, halfLifeDays: 60 } },
  { name: "half-life 365d", config: { ...DEFAULT_CONFIG, halfLifeDays: 365 } },
  { name: "down -2 (old)", config: { ...DEFAULT_CONFIG, downWeight: -2 } },
  { name: "no forgiveness", config: { ...DEFAULT_CONFIG, dislikeForgiveness: 0 } },
  { name: "no pairs", config: { ...DEFAULT_CONFIG, pairWeight: 0 } },
  { name: "pairs x2", config: { ...DEFAULT_CONFIG, pairWeight: 1.2 } },
  { name: "pairs beyond tags only", config: { ...DEFAULT_CONFIG, pairBaseline: 1 } },
  { name: "pairs half beyond", config: { ...DEFAULT_CONFIG, pairBaseline: 0.5 } },
  { name: "pairs from 2 posts", config: { ...DEFAULT_CONFIG, minPairPosts: 2 } },
  { name: "down -3", config: { ...DEFAULT_CONFIG, downWeight: -3 } },
  { name: "favorite 3", config: { ...DEFAULT_CONFIG, favoriteWeight: 3 } },
  { name: "shrink 2", config: { ...DEFAULT_CONFIG, shrink: 2 } },
  { name: "shrink 10", config: { ...DEFAULT_CONFIG, shrink: 10 } },
  { name: "flat categories", config: { ...DEFAULT_CONFIG, categoryWeight: { artist: 1, character: 1, copyright: 1, general: 1, meta: 1 } } },
  { name: "rarity (feed proxy)", config: DEFAULT_CONFIG, proxyRarity: true },
];

function modelFor(variant: Variant, rated: readonly Rated[], pool: readonly Pooled[], now: Date): TasteModel {
  const model = buildModel(rated, { config: variant.config, now });

  if (!variant.proxyRarity) {
    return model;
  }

  // A tag on a share `f` of the follow feed is treated as being on `f` of a nominal catalog.
  const counts: Record<string, number> = {};

  for (const post of pool) {
    for (const tag of post.tags) {
      counts[tag.name] = (counts[tag.name] ?? 0) + 1;
    }
  }

  const scaled = Object.fromEntries(Object.entries(counts).map(([name, count]) => [name, Math.max(1, Math.round((count / pool.length) * 10_000_000))]));

  return withRarity(model, scaled);
}

function leaveOneOut(variant: Variant, rated: readonly Rated[], pool: readonly Pooled[], now: Date) {
  const liked: number[] = [];
  const disliked: number[] = [];

  for (const [index, held] of rated.entries()) {
    const rest = rated.filter((_, i) => i !== index);
    const model = modelFor(variant, rest, pool, now);
    const post = { id: held.postId, score: 0, tags: withCount(held.tags) };
    const value = percentile(model, post, pool);

    (weightOf(held, variant.config) > 0 ? liked : disliked).push(value);
  }

  return { liked: summarize(liked), disliked: summarize(disliked) };
}

function temporal(variant: Variant, rated: readonly Rated[], pool: readonly Pooled[]) {
  const sorted = rated.toSorted((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
  const cut = Math.floor(sorted.length * 0.8);
  const train = sorted.slice(0, cut);
  const test = sorted.slice(cut).filter((entry) => weightOf(entry, variant.config) > 0);
  const now = test[0]?.at ?? new Date();
  const model = modelFor(variant, train, pool, now);

  return summarize(test.map((entry) => percentile(model, { id: entry.postId, score: 0, tags: withCount(entry.tags) }, pool)));
}

const danbooruRow = z.object({
  id: z.number(),
  score: z.number(),
  tag_string_artist: z.string(),
  tag_string_character: z.string(),
  tag_string_copyright: z.string(),
  tag_string_general: z.string(),
  tag_string_meta: z.string(),
});

/** The newest Posts on Danbooru, a plain sample of what the Source holds. Two public requests, no key. */
async function latestDanbooru(): Promise<Pooled[]> {
  const out: Pooled[] = [];
  const categories = [
    ["tag_string_artist", "artist"],
    ["tag_string_character", "character"],
    ["tag_string_copyright", "copyright"],
    ["tag_string_general", "general"],
    ["tag_string_meta", "meta"],
  ] as const;

  for (const page of [1, 2]) {
    // The two reads are sequential on purpose: one request at a time, as the Source asks.
    // oxlint-disable-next-line no-await-in-loop
    const response = await fetch(`https://danbooru.donmai.us/posts.json?limit=100&page=${page}`, {
      headers: { "user-agent": "unibooru-for-you-eval (offline model check)" },
    });

    if (!response.ok) {
      break;
    }

    // oxlint-disable-next-line no-await-in-loop
    for (const post of z.array(danbooruRow).parse(await response.json())) {
      out.push({
        id: `danbooru:${post.id}`,
        score: post.score,
        tags: categories.flatMap(([field, category]) =>
          post[field]
            .split(" ")
            .filter(Boolean)
            .map((name) => ({ name, category, postCount: null }))
        ),
      });
    }
  }

  return out;
}

const fmt = (value: number) => (Number.isNaN(value) ? "  n/a" : value.toFixed(3));

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  try {
    const wanted = process.argv[2] ?? null;
    const { rows: accounts } = await pool.query(
      wanted
        ? `select a.account_id, u.username from post_actions a join "user" u on u.id = a.account_id where u.username = $1 group by 1, 2`
        : `select a.account_id, u.username, count(*) n from post_actions a join "user" u on u.id = a.account_id group by 1, 2 order by n desc limit 1`,
      wanted ? [wanted] : []
    );
    const account = z.object({ account_id: z.string(), username: z.string().nullable() }).safeParse(accounts[0]);

    if (!account.success) {
      process.stdout.write("No Account with ratings found.\n");

      return;
    }

    const rows = z.array(actionRow).parse((await pool.query("select * from post_actions where account_id = $1", [account.data.account_id])).rows);
    const allFeed = z
      .array(snapshotRow)
      .parse((await pool.query("select snapshot from feed_items fi join follows f on f.target_id = fi.target_id where f.user_id = $1", [account.data.account_id])).rows)
      .map((row) => row.snapshot);
    const neutral = await latestDanbooru().catch(() => []);

    // Taste is per Source, so each Source gets its own model from its own ratings, as the feed builds it.
    for (const source of [...new Set(rows.map((row) => row.source))].toSorted()) {
      const sourceRows = rows.filter((row) => row.source === source);
      const rated = ratingsOf(sourceRows);
      const rating = new Set(sourceRows.map((row) => row.post_id));
      const unique = [...new Map(allFeed.filter((post) => post.id.startsWith(`${source}:`) && !rating.has(post.id)).map((post) => [post.id, post])).values()];
      const likedCount = rated.filter((entry) => weightOf(entry) > 0).length;
      const dislikedCount = rated.length - likedCount;

      process.stdout.write(
        `\n== ${source} ==\nAccount ${account.data.username ?? account.data.account_id}: ${rated.length} rated Posts with tags (${likedCount} liked, ${dislikedCount} disliked), ${unique.length} unrated Posts in the follow feed as the comparison pool.\n`
      );

      if (likedCount < 10) {
        process.stdout.write("Too little data for the numbers below to mean much (want 10+ liked).\n");
      }

      const pools: { name: string; posts: Pooled[]; note: string }[] = [
        ...(source === "danbooru"
          ? [{ name: "neutral: latest Danbooru Posts", posts: neutral, note: "a plain sample of the Source; this is the one to trust" }]
          : []),
        {
          name: "follow feed",
          posts: unique.map((post) => ({ id: post.id, score: post.score, tags: withCount(post.tags) })),
          note: "biased: these Posts match tags the Account follows, so they outscore its own favorites and rarity from them is meaningless",
        },
      ];

      for (const { name, posts, note } of pools) {
        if (posts.length < 30 || rated.length === 0) {
          process.stdout.write(`\nPool ${name}: only ${posts.length} Posts, skipped.\n`);
          continue;
        }

        const now = new Date();

        process.stdout.write(`\nPool ${name} (${posts.length} Posts, ${note})\n`);
        process.stdout.write("variant               | LOO liked mean  top10% (n) | LOO disliked mean | temporal liked mean  top10% (n)\n");

        for (const variant of variants) {
          const loo = leaveOneOut(variant, rated, posts, now);
          const later = temporal(variant, rated, posts);

          process.stdout.write(
            `${variant.name.padEnd(21)} | ${fmt(loo.liked.mean)}  ${fmt(loo.liked.top10)} (${String(loo.liked.n).padStart(3)})     | ${fmt(loo.disliked.mean)} (${String(loo.disliked.n).padStart(3)})     | ${fmt(later.mean)}  ${fmt(later.top10)} (${String(later.n).padStart(3)})\n`
          );
        }
      }
    }

    process.stdout.write("\nMean is the share of the pool a held-out Post outscores (0.5 is chance; liked should be high, disliked low).\n");

    const { rows: picks } = await pool.query(
      `select p.explore,
         count(*)::int as served,
         count(*) filter (where exists (select 1 from post_actions a where a.account_id = p.account_id and a.post_id = p.post_id and ((a.kind = 'favorite' and a.value = 1) or (a.kind = 'vote' and a.value = 1))))::int as liked,
         count(*) filter (where exists (select 1 from post_actions a where a.account_id = p.account_id and a.post_id = p.post_id and a.kind = 'vote' and a.value = -1))::int as disliked
       from for_you_picks p where p.account_id = $1 group by p.explore order by p.explore`,
      [account.data.account_id]
    );

    process.stdout.write("\nServed picks, by kind\n");

    for (const row of z.array(z.object({ explore: z.boolean(), served: z.number(), liked: z.number(), disliked: z.number() })).parse(picks)) {
      process.stdout.write(
        `${row.explore ? "explore" : "exploit"}: served ${row.served}, liked ${row.liked} (${row.served === 0 ? "n/a" : ((100 * row.liked) / row.served).toFixed(1)}%), disliked ${row.disliked}\n`
      );
    }

    if (picks.length === 0) {
      process.stdout.write("No picks served yet.\n");
    }
  } finally {
    await pool.end();
  }
}

void main();
