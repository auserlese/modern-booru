import { createHash } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  type ForYouItem,
  type ForYouPage,
  type Post,
  type SourceId,
  TASTE_MIN_LIKES,
  safeRatings,
  type TasteProfile,
  type TasteTag,
  forYouItemSchema,
} from "@unibooru/schemas";
import { and, count, desc, eq, inArray, isNotNull, isNull, lt, max, sql } from "drizzle-orm";
import { z } from "zod";

import type { Viewer } from "../auth/viewer";
import type { Database } from "../db/db.module";
import { collectionItems, collections, forYouPicks, postActions } from "../db/schema";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";
import { DB } from "../db/tokens";
import type { UpstreamCache } from "../sources/cache";
import { SourceError } from "../sources/errors";
import { UPSTREAM_CACHE } from "../sources/tokens";
import { sourcePostSchema } from "../sources/adapter";
import { SourcesService } from "../sources/sources.service";
import {
  BASELINE_FILL_MAX,
  BASELINE_SAMPLE,
  BASELINE_TTL_SECONDS,
  baselineKey,
  contextTagsOf,
  storedBaselineSchema,
  toBaseline,
  toStored,
} from "./baselines";
import {
  type Baselines,
  buildModel,
  type Candidate,
  contextPairs,
  DEFAULT_CONFIG,
  insightsOf,
  leaders,
  MAX_QUERY_TAGS,
  pickCovers,
  planQueries,
  rank,
  type Rated,
  type Skipped,
  withCatalogCategories as catalogCategories,
  shapeOf,
  signaturePairs,
  summarize,
  type TasteInsights,
  type TasteModel,
  weightOf,
  withRarity,
} from "./taste-model";

/** Ratings older than the tag snapshot are read back from their Source this many at a time, per request. */
const BACKFILL_PER_REQUEST = 30;
const BACKFILL_PARALLEL = 5;
const QUERY_PARALLEL = 4;
const QUERY_LIMIT = 40;
const POOL_SIZE = 150;
/** A generation is kept this long, so scrolling on after a break still finds its place. */
const POOL_TTL_SECONDS = 2 * 60 * 60;
/** Generations one request may build to fill a page when the ones it reads give too few Posts. */
const MAX_BUILDS_PER_PAGE = 3;
/** Posts remembered as served within one feed, so a later generation never repeats them. */
const SEEN_MAX = 3000;
const PROFILE_TAGS = 12;
const LEADERS_PER_GROUP = 8;
const PROFILE_PAIRS = 6;
/** Skipped Posts read per model build, and how long a Post must have been on screen before not rating it counts as a skip. */
const SKIPPED_MAX = 2000;
const SKIPPED_AFTER_MS = inMilliseconds(1, TIME_UNIT.HOUR);
/** Favorites read to find a picture for each name on the profile, and how many of the newest show on their own. */
const SHELF_FAVORITES = 400;
const SHELF_RECENT = 18;
/** What the page shows of each list, so only those names need a picture: characters in the wall, other lists in rows. */
const SHOWN_CHARACTERS = 9;
const SHOWN_ROWS = 6;
/** Names without a Favorite to picture them that the profile reads a liked Post for, per request. */
const COVER_BACKFILL = 24;
/** How many tags the Source may be asked about when the catalog lacks their counts: the strongest likes and dislikes. */
const RARITY_UPSTREAM_TAGS = 200;
const MODEL_TTL_MS = inMilliseconds(5, TIME_UNIT.MINUTE);
const MODEL_CACHE_MAX = 32;
/**
 * The lowest post score a search asks for, per Source. These are guesses from how scores usually run, not measurements,
 * so a search that finds fewer than `MIN_FLOORED_RESULTS` Posts with the floor is asked again without it.
 */
const QUALITY_FLOOR: Partial<Record<SourceId, number>> = {
  danbooru: 10,
  gelbooru: 5,
  e621: 15,
  yandere: 10,
  konachan: 5,
};
const MIN_FLOORED_RESULTS = 8;
/** Terms Safe mode adds to a search, which share its tag limit. */
const SAFE_MODE_TERMS = 2;

/**
 * One generation of the feed: what a round of searches found, ranked. The feed is endless because the next
 * generation reads the Source's next page of each search, and `searches` says where each stopped.
 */
const poolSchema = z.object({
  items: z.array(forYouItemSchema),
  hidden: z.number().int().nonnegative(),
  searches: z.record(
    z.string(),
    z.object({ mode: z.enum(["floor", "plain"]), cursor: z.string().nullable() })
  ),
  /** Every Post this generation and the ones before it served. */
  seen: z.array(z.string()),
});
type Pool = z.infer<typeof poolSchema>;

/** A place in the feed: which generation, and how far into it. */
const cursorPattern = /^(\d{1,4})(?:\.(\d{1,5}))?$/;

function parseCursor(cursor: string | null): { generation: number; offset: number } {
  if (cursor === null) {
    return { generation: 0, offset: 0 };
  }

  const match = cursorPattern.exec(cursor);

  if (!match) {
    throw new SourceError("invalid_cursor", "This page cursor is not valid.");
  }

  // A bare number is an offset into the first generation.
  return match[2] === undefined
    ? { generation: 0, offset: Number(match[1]) }
    : { generation: Number(match[1]), offset: Number(match[2]) };
}

const exhausted = (pool: Pool) =>
  Object.values(pool.searches).every((search) => search.cursor === null);

/** Small seeded generator (mulberry32): the same seed asks the same questions, a new one asks new ones. */
function randomFrom(seed: string): () => number {
  let state = createHash("sha1").update(seed).digest().readUInt32LE(0);

  return () => {
    state = (state + 0x6d2b79f5) | 0;

    let t = Math.imul(state ^ (state >>> 15), 1 | state);

    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type FeedArm = "control" | "context";

/**
 * The share of feeds ranked without the context term, so the live hit rates of both rankings can be compared
 * (`scripts/for-you-live.ts`). Set it to 0 and delete the arm code once the comparison is decided.
 */
export const FOR_YOU_CONTROL_SHARE = 0.5;

/** A feed's arm is a pure function of its seed, so every generation and page of one feed is ranked the same way. */
export function armOf(seed: string, controlShare = FOR_YOU_CONTROL_SHARE): FeedArm {
  const fraction = createHash("sha1").update(seed).digest().readUInt32LE(0) / 4294967296;

  return fraction < controlShare ? "control" : "context";
}

export const rankedFor = (model: TasteModel, arm: FeedArm): TasteModel =>
  arm === "control" ? { ...model, config: { ...model.config, contextWeight: 0 } } : model;

const toTasteTags = (
  tags: readonly { name: string; category: TasteTag["category"] }[]
): TasteTag[] => tags.map(({ name, category }) => ({ name, category }));

type Rating = { rated: Rated[]; acted: ReadonlySet<string> };

/**
 * The For You feed. What an Account favorited and voted becomes a per-tag taste model; the model picks what to
 * ask the Sources and ranks what they return. Nothing here is sent upstream except tag names to search.
 */
/** The For You page as the service builds it: whole Posts, before the grid's slimmer shape and the viewer's own state go on. */
export type ForYouListing = Omit<ForYouPage, "items" | "tagCounts"> & { items: Post[] };

@Injectable()
export class TasteService {
  private readonly log = new Logger(TasteService.name);
  private readonly models = new Map<
    string,
    {
      version: string;
      expiresAt: number;
      model: TasteModel;
      acted: ReadonlySet<string>;
      insights: TasteInsights;
    }
  >();

  /** One baseline fill in flight per Account, Source and safe flag. */
  private readonly fills = new Map<string, Promise<void>>();
  /** Bumped when a fill stored baselines, so the model kept for that key is rebuilt with them. */
  private readonly baselineEpochs = new Map<string, number>();

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(SourcesService) private readonly sources: SourcesService,
    @Inject(UPSTREAM_CACHE) private readonly cache: UpstreamCache
  ) {}

  /**
   * The Account's rated Posts on one Source with their tags, reading back tags for ratings made before they were kept.
   * Taste is per Source: tags mean different things on each, so another Source's ratings never enter the model.
   */
  private async rating(viewer: Viewer, accountId: string, source: SourceId): Promise<Rating> {
    const rows = await this.db
      .select()
      .from(postActions)
      .where(and(eq(postActions.accountId, accountId), eq(postActions.source, source)));
    const byPost = new Map<
      string,
      {
        favorite: 0 | 1;
        vote: -1 | 0 | 1;
        quality: boolean;
        at: Date | null;
        tags: TasteTag[] | null;
      }
    >();

    for (const row of rows) {
      const entry = byPost.get(row.postId) ?? {
        favorite: 0,
        vote: 0,
        quality: false,
        at: null,
        tags: null,
      };

      if (row.kind === "favorite") {
        entry.favorite = row.value === 1 ? 1 : 0;
      } else {
        entry.vote = row.value === 1 ? 1 : row.value === -1 ? -1 : 0;
        entry.quality = row.reason === "quality";
      }

      entry.tags ??= row.tags;
      entry.at = entry.at && entry.at > row.updatedAt ? entry.at : row.updatedAt;
      byPost.set(row.postId, entry);
    }

    const missing = [...byPost.entries()]
      .filter(([, entry]) => entry.tags === null && weightOf(entry) !== 0)
      .slice(0, BACKFILL_PER_REQUEST);

    for (let at = 0; at < missing.length; at += BACKFILL_PARALLEL) {
      // oxlint-disable-next-line no-await-in-loop
      await Promise.all(
        missing.slice(at, at + BACKFILL_PARALLEL).map(async ([postId, entry]) => {
          const tags = await this.readTags(viewer, accountId, postId);

          if (tags) {
            entry.tags = tags;
          }
        })
      );
    }

    const rated: Rated[] = [];
    const acted = new Set<string>();

    for (const [postId, entry] of byPost) {
      acted.add(postId);

      if (entry.tags && weightOf(entry) !== 0) {
        rated.push({ ...entry, postId, tags: entry.tags });
      }
    }

    return { rated, acted };
  }

  /** The model with how common each of its strongest tags is on the Source. Counts that cannot be read leave the model as it was. */
  private async withSourceRarity(
    viewer: Viewer,
    source: SourceId,
    model: TasteModel
  ): Promise<TasteModel> {
    const names = [...model.affinities.values()]
      .toSorted((a, b) => Math.abs(b.affinity) - Math.abs(a.affinity))
      .map((affinity) => affinity.name);

    return withRarity(
      model,
      await this.sources.tagCounts(source, names, viewer, RARITY_UPSTREAM_TAGS)
    );
  }

  private async readTags(
    viewer: Viewer,
    accountId: string,
    postId: string
  ): Promise<TasteTag[] | null> {
    try {
      const post = await this.sources.getSourcePost(postId, viewer);
      const tags = toTasteTags(post.tags);

      await this.db
        .update(postActions)
        .set({ tags })
        .where(
          and(
            eq(postActions.accountId, accountId),
            eq(postActions.postId, postId),
            isNull(postActions.tags)
          )
        );

      return tags;
    } catch (error) {
      // A deleted Post or a Source that is down: try again on a later request.
      this.log.debug(`tags of ${postId} not read back: ${String(error)}`);

      return null;
    }
  }

  /** The rated Posts with each tag's category as the Source's Tag catalog states it, since a kept snapshot can say `general` for a tag the Source typed elsewhere. */
  private async withCatalogCategories(source: SourceId, rated: Rated[]): Promise<Rated[]> {
    const names = [...new Set(rated.flatMap((post) => post.tags.map((tag) => tag.name)))];

    return catalogCategories(rated, await this.sources.tagCategories(source, names));
  }

  /** What a model was built from: it changes when a rating changes or when a missing tag snapshot is filled in. */
  private async ratingsVersion(accountId: string, source: SourceId): Promise<string> {
    const [row] = await this.db
      .select({
        total: count(),
        untagged: count(sql`case when ${postActions.tags} is null then 1 end`),
        latest: max(postActions.updatedAt),
      })
      .from(postActions)
      .where(and(eq(postActions.accountId, accountId), eq(postActions.source, source)));

    return `${row?.total}:${row?.untagged}:${row?.latest?.getTime()}`;
  }

  /**
   * The Account's model on one Source, rebuilt only when its ratings changed or after a few minutes (ratings age, so a
   * model is never served for long). Kept in this process: the model is megabytes of Maps, and reading it back from
   * Redis would cost about as much as building it.
   */
  private async modelOf(
    viewer: Viewer,
    accountId: string,
    source: SourceId,
    safe: boolean
  ): Promise<{ model: TasteModel; acted: ReadonlySet<string>; insights: TasteInsights }> {
    // Baselines differ for a safe reader: the same search returns other Posts.
    const key = `${accountId}:${source}:${safe ? "safe" : "all"}`;
    const epoch = this.baselineEpochs.get(key) ?? 0;
    const version = `${await this.ratingsVersion(accountId, source)}:${epoch}`;
    const kept = this.models.get(key);

    if (kept?.version === version && kept.expiresAt > Date.now()) {
      this.models.delete(key);
      this.models.set(key, kept);

      return kept;
    }

    const rating = await this.rating(viewer, accountId, source);
    const { acted } = rating;
    const rated = await this.withCatalogCategories(source, rating.rated);
    const baselines = await this.cachedBaselines(source, safe, contextTagsOf(rated), {
      viewer,
      key,
    });
    const skipped =
      DEFAULT_CONFIG.skipWeight === 0 ? [] : await this.skippedPosts(accountId, source, acted);
    const model = buildModel(rated, { baselines, skipped });
    const entry = {
      version,
      expiresAt: Date.now() + MODEL_TTL_MS,
      model,
      acted,
      insights: insightsOf(rated),
    };

    this.models.delete(key);
    this.models.set(key, entry);

    for (const oldest of this.models.keys()) {
      if (this.models.size <= MODEL_CACHE_MAX) {
        break;
      }

      this.models.delete(oldest);
    }

    return entry;
  }

  /**
   * The baselines of these context tags that are already cached. The missing ones are read in the background, never
   * here: a baseline is a search on the shared upstream budget, and the feed must not wait for it.
   */
  private async cachedBaselines(
    source: SourceId,
    safe: boolean,
    tags: readonly string[],
    fill: { viewer: Viewer; key: string }
  ): Promise<Baselines> {
    const read = await Promise.all(
      tags.map(async (tag) => ({
        tag,
        stored: await this.cache.peek(baselineKey(source, safe, tag), storedBaselineSchema),
      }))
    );
    const missing = read.filter((entry) => !entry.stored).map((entry) => entry.tag);

    if (missing.length > 0 && !this.fills.has(fill.key)) {
      const flight = this.fillBaselines(
        fill.viewer,
        source,
        safe,
        missing.slice(0, BASELINE_FILL_MAX)
      )
        .then((stored) => {
          if (stored > 0) {
            this.baselineEpochs.set(fill.key, (this.baselineEpochs.get(fill.key) ?? 0) + 1);
          }
        })
        .catch((error: unknown) => {
          this.log.debug(`baseline fill failed: ${String(error)}`);
        })
        .finally(() => {
          this.fills.delete(fill.key);
        });

      this.fills.set(fill.key, flight);
    }

    return new Map(
      read.flatMap(({ tag, stored }) => (stored ? [[tag, toBaseline(stored)] as const] : []))
    );
  }

  /** Reads each tag's own Posts one search at a time and keeps what they carry. Returns how many were kept. */
  private async fillBaselines(
    viewer: Viewer,
    source: SourceId,
    safe: boolean,
    tags: readonly string[]
  ): Promise<number> {
    let stored = 0;

    for (const tag of tags) {
      try {
        // oxlint-disable-next-line no-await-in-loop
        const page = await this.sources.listPosts(
          { source, q: tag, raw: false, cursor: null, limit: BASELINE_SAMPLE },
          viewer
        );

        // oxlint-disable-next-line no-await-in-loop
        await this.cache.put(
          baselineKey(source, safe, tag),
          BASELINE_TTL_SECONDS,
          toStored(page.items)
        );
        stored += 1;
      } catch (error) {
        this.log.debug(`baseline of ${tag} not read: ${String(error)}`);
      }
    }

    return stored;
  }

  /** Posts the page showed that the Account looked at for a while and did not rate, newest first. */
  private async skippedPosts(
    accountId: string,
    source: SourceId,
    acted: ReadonlySet<string>
  ): Promise<Skipped[]> {
    const rows = await this.db
      .select({ postId: forYouPicks.postId, at: forYouPicks.seenAt, tags: forYouPicks.tags })
      .from(forYouPicks)
      .where(
        and(
          eq(forYouPicks.accountId, accountId),
          eq(forYouPicks.source, source),
          isNotNull(forYouPicks.seenAt),
          isNotNull(forYouPicks.tags),
          lt(forYouPicks.seenAt, new Date(Date.now() - SKIPPED_AFTER_MS))
        )
      )
      .orderBy(desc(forYouPicks.seenAt))
      .limit(SKIPPED_MAX);

    return rows.flatMap((row) =>
      row.tags && !acted.has(row.postId) ? [{ postId: row.postId, at: row.at, tags: row.tags }] : []
    );
  }

  /** The newest Favorites on a Source as whole Posts, for the pictures a profile shows. Rows that no longer parse are left out. */
  private async favoritePosts(
    viewer: Viewer,
    accountId: string,
    source: SourceId
  ): Promise<Post[]> {
    const safe = await this.sources.isSafe(viewer);
    const rows = await this.db
      .select({ snapshot: collectionItems.snapshot })
      .from(collectionItems)
      .innerJoin(collections, eq(collections.id, collectionItems.collectionId))
      .where(
        and(
          eq(collections.userId, accountId),
          eq(collections.kind, "favorites"),
          eq(collectionItems.status, "live"),
          sql`${collectionItems.snapshot}->>'source' = ${source}`,
          safe
            ? sql`${collectionItems.snapshot}->>'rating' in (${sql.join(
                safeRatings.map((rating) => sql`${rating}`),
                sql`, `
              )})`
            : sql`true`
        )
      )
      .orderBy(desc(collectionItems.addedAt))
      .limit(SHELF_FAVORITES);

    return rows.flatMap(({ snapshot }) => {
      const parsed = sourcePostSchema.safeParse(snapshot);

      return parsed.success ? [this.sources.toPost(parsed.data)] : [];
    });
  }

  /**
   * The Posts the Account liked (a Favorite or an up Vote) that carry every given tag, newest first, read from the
   * tags saved when it rated them. A Post the Source no longer serves, or the Blacklist or safe mode hides, is left out.
   */
  async likedPosts(
    viewer: Viewer,
    accountId: string,
    source: SourceId,
    tags: readonly string[],
    limit: number
  ): Promise<{ posts: Post[]; total: number }> {
    const carries = tags.map(
      (name) => sql`${postActions.tags} @> ${JSON.stringify([{ name }])}::jsonb`
    );
    const rows = await this.db
      .select({ postId: postActions.postId, at: max(postActions.updatedAt) })
      .from(postActions)
      .where(
        and(
          eq(postActions.accountId, accountId),
          eq(postActions.source, source),
          eq(postActions.value, 1),
          ...carries
        )
      )
      .groupBy(postActions.postId)
      .orderBy(desc(max(postActions.updatedAt)));
    const safe = await this.sources.isSafe(viewer);
    const visible = (post: Post | null): post is Post =>
      post?.blacklistedBy === null && (!safe || safeRatings.includes(post.rating));
    const posts: Post[] = [];
    const ids = rows.slice(0, limit).map((row) => row.postId);

    for (let at = 0; at < ids.length; at += BACKFILL_PARALLEL) {
      // oxlint-disable-next-line no-await-in-loop
      const read = await Promise.all(
        ids
          .slice(at, at + BACKFILL_PARALLEL)
          .map((id) => this.sources.getPost(id, viewer).catch(() => null))
      );

      posts.push(...read.filter(visible));
    }

    return { posts, total: rows.length };
  }

  async profile(
    viewer: Viewer,
    accountId: string,
    source: SourceId
  ): Promise<Omit<TasteProfile, "shelf"> & { shelf: Post[] }> {
    const kept = await this.modelOf(viewer, accountId, source, await this.sources.isSafe(viewer));
    const model = await this.withSourceRarity(viewer, source, kept.model);
    const { likes, dislikes } = summarize(model, PROFILE_TAGS);
    const leading = leaders(model, LEADERS_PER_GROUP);
    const contextual = contextPairs(model, PROFILE_PAIRS);
    const pairs = contextual.length > 0 ? contextual : signaturePairs(model, PROFILE_PAIRS);
    const { rising } = kept.insights;
    const favorites = await this.favoritePosts(viewer, accountId, source);
    const wanted = [
      ...pairs.map((pair) => ({
        key: `${pair.a.name}|${pair.b.name}`,
        tags: [pair.a.name, pair.b.name],
      })),
      ...[
        ...leading.character.slice(0, SHOWN_CHARACTERS),
        ...leading.artist.slice(0, SHOWN_ROWS),
        ...leading.voiceActor.slice(0, SHOWN_ROWS),
        ...leading.copyright.slice(0, SHOWN_ROWS),
        ...leading.general.slice(0, SHOWN_ROWS),
        ...rising.slice(0, SHOWN_ROWS),
      ].map((tag) => ({ key: tag.name, tags: [tag.name] })),
    ];
    const covers = pickCovers(
      wanted,
      favorites.map((post) => ({ id: post.id, tags: new Set(post.tags.map((tag) => tag.name)) }))
    );
    const lacking = wanted.filter((entry) => !covers[entry.key]).slice(0, COVER_BACKFILL);
    const upvoted = new Map<string, Post>();

    // A name whose liked Posts were only up-voted has no Favorite snapshot, so its picture is read from the Source.
    for (let at = 0; at < lacking.length; at += BACKFILL_PARALLEL) {
      // oxlint-disable-next-line no-await-in-loop
      await Promise.all(
        lacking.slice(at, at + BACKFILL_PARALLEL).map(async (entry) => {
          const [post] = (await this.likedPosts(viewer, accountId, source, entry.tags, 1)).posts;

          if (post) {
            covers[entry.key] = [post.id];
            upvoted.set(post.id, post);
          }
        })
      );
    }

    const recent = favorites.slice(0, SHELF_RECENT).map((post) => post.id);
    const shown = new Set([...Object.values(covers).flat(), ...recent]);
    const shelf = [
      ...favorites.filter((post) => shown.has(post.id)),
      ...[...upvoted.values()].filter((post) => !favorites.some((fav) => fav.id === post.id)),
    ];

    return {
      liked: model.liked,
      disliked: model.disliked,
      ready: model.liked >= TASTE_MIN_LIKES,
      likes,
      dislikes,
      leaders: leading,
      pairs,
      favorites: kept.insights.favorites,
      upVotes: kept.insights.upVotes,
      since: kept.insights.since?.toISOString() ?? null,
      ...shapeOf(model),
      rising,
      recentLiked: kept.insights.recentLiked,
      shelf,
      covers,
      recent,
    };
  }

  async page(
    viewer: Viewer,
    accountId: string,
    {
      cursor,
      limit,
      seed,
      source,
    }: { cursor: string | null; limit: number; seed: string; source: SourceId }
  ): Promise<ForYouListing> {
    const start = parseCursor(cursor);
    const safe = await this.sources.isSafe(viewer);
    const { model, acted } = await this.modelOf(viewer, accountId, source, safe);

    if (model.liked < TASTE_MIN_LIKES) {
      return { items: [], nextCursor: null, ready: false, hidden: 0, why: {} };
    }

    const arm = armOf(seed);

    const taken: ForYouItem[] = [];
    let generation = start.generation;
    let offset = start.offset;
    let hidden = 0;
    let builds = 0;
    let pool: Pool | null = null;

    while (taken.length < limit) {
      // oxlint-disable-next-line no-await-in-loop
      pool = await this.generation(
        viewer,
        model,
        acted,
        { accountId, source, safe, seed, arm, generation },
        builds < MAX_BUILDS_PER_PAGE
      );

      if (!pool) {
        break;
      }

      if (offset === 0) {
        hidden += pool.hidden;
      }

      const slice = pool.items.slice(offset, offset + limit - taken.length);

      taken.push(...slice);
      offset += slice.length;

      if (offset < pool.items.length || exhausted(pool)) {
        break;
      }

      generation += 1;
      offset = 0;
      builds += 1;
    }

    await this.recordPicks(accountId, source, arm, taken);

    const more = pool !== null && (offset < pool.items.length || !exhausted(pool));
    const next =
      pool !== null && offset >= pool.items.length
        ? `${generation + 1}.0`
        : `${generation}.${offset}`;

    return {
      items: taken.map((item) => item.post),
      nextCursor: more ? next : null,
      ready: true,
      hidden,
      why: Object.fromEntries(
        taken.map((item) => [item.post.id, { because: item.because, explore: item.explore }])
      ),
    };
  }

  private readonly builds = new Map<string, Promise<Pool | null>>();

  /**
   * The generation at `at`: kept from an earlier request, or built now from the one before it. A generation that was
   * lost (it expired) ends the feed instead of repeating Posts the reader has seen. `build` false reads only.
   */
  private async generation(
    viewer: Viewer,
    model: TasteModel,
    acted: ReadonlySet<string>,
    at: {
      accountId: string;
      source: SourceId;
      safe: boolean;
      seed: string;
      arm: FeedArm;
      generation: number;
    },
    build: boolean
  ): Promise<Pool | null> {
    const key = (generation: number) =>
      `foryou:${at.accountId}:${at.source}:${at.safe ? "safe" : "all"}:${at.seed}:${generation}`;
    const kept = await this.cache.peek(key(at.generation), poolSchema);

    if (kept || !build) {
      return kept;
    }

    const running = this.builds.get(key(at.generation));

    if (running) {
      return running;
    }

    const previous =
      at.generation === 0 ? null : await this.cache.peek(key(at.generation - 1), poolSchema);

    if (at.generation > 0 && !previous) {
      return null;
    }

    const flight = this.build(
      viewer,
      model,
      acted,
      at.source,
      at.safe,
      `${at.accountId}:${at.seed}`,
      at.arm,
      previous
    )
      .then(async (pool) => {
        await this.cache.put(key(at.generation), POOL_TTL_SECONDS, pool);

        return pool;
      })
      .catch((error: unknown) => {
        // A round that no Source answered is not kept, so a later request asks again.
        if (error instanceof SourceError && error.code === "upstream_unavailable") {
          return null;
        }

        throw error;
      })
      .finally(() => {
        this.builds.delete(key(at.generation));
      });

    this.builds.set(key(at.generation), flight);

    return flight;
  }

  /** Notes that these Posts were served, whether each was an exploration pick, and which arm ranked the feed, so likes can be counted per kind of pick and per arm later. */
  private async recordPicks(
    accountId: string,
    source: SourceId,
    arm: FeedArm,
    items: readonly {
      post: { id: string; tags: readonly { name: string; category: TasteTag["category"] }[] };
      explore: boolean;
    }[]
  ): Promise<void> {
    if (items.length === 0) {
      return;
    }

    await this.db
      .insert(forYouPicks)
      .values(
        items.map((item) => ({
          accountId,
          postId: item.post.id,
          source,
          explore: item.explore,
          arm,
          tags: toTasteTags(item.post.tags),
        }))
      )
      .onConflictDoNothing();
  }

  /** Notes that the Account's page showed these served Posts. The first report is kept; ids never served are ignored. */
  async markSeen(accountId: string, source: SourceId, postIds: readonly string[]): Promise<void> {
    await this.db
      .update(forYouPicks)
      .set({ seenAt: sql`now()` })
      .where(
        and(
          eq(forYouPicks.accountId, accountId),
          eq(forYouPicks.source, source),
          inArray(forYouPicks.postId, [...postIds]),
          isNull(forYouPicks.seenAt)
        )
      );
  }

  /**
   * One search, one page of it. The first time, the score floor is tried and kept only when it finds enough; later the
   * same way of asking continues from where it stopped.
   */
  private async search(
    viewer: Viewer,
    source: SourceId,
    q: string,
    floor: number | undefined,
    before: { mode: "floor" | "plain"; cursor: string | null } | undefined
  ) {
    const run = (query: string, cursor: string | null) =>
      this.sources.listPosts({ source, q: query, raw: false, cursor, limit: QUERY_LIMIT }, viewer);
    const asked = (mode: "floor" | "plain") => (mode === "floor" ? `${q} score:>=${floor}` : q);

    if (before) {
      const page = await run(asked(before.mode), before.cursor);

      return { page, state: { mode: before.mode, cursor: page.nextCursor } };
    }

    if (floor !== undefined) {
      const high = await run(asked("floor"), null).catch(() => null);

      if (high && high.items.length >= MIN_FLOORED_RESULTS) {
        return { page: high, state: { mode: "floor" as const, cursor: high.nextCursor } };
      }
    }

    const page = await run(q, null);

    return { page, state: { mode: "plain" as const, cursor: page.nextCursor } };
  }

  private async build(
    viewer: Viewer,
    model: TasteModel,
    acted: ReadonlySet<string>,
    source: SourceId,
    safe: boolean,
    seed: string,
    arm: FeedArm,
    previous: Pool | null
  ): Promise<Pool> {
    const caps = await this.sources.queryCapabilitiesFor(source, viewer);
    const floor = QUALITY_FLOOR[source];
    // A score term takes a tag slot on Sources where it is not free.
    const floorTerms = floor === undefined || caps.freeMetatags.includes("score") ? 0 : 1;
    const maxTags =
      caps.tagLimit === null
        ? MAX_QUERY_TAGS
        : Math.max(1, caps.tagLimit - (safe ? SAFE_MODE_TERMS : 0) - floorTerms);
    const ranked = await this.withSourceRarity(viewer, source, model);
    const plan = planQueries(ranked, maxTags, randomFrom(seed));
    const seen = new Set(previous?.seen ?? []);
    const candidates: Candidate[] = [];
    const searches: Pool["searches"] = {};
    let hidden = 0;
    let answered = 0;
    // A search the Source has nothing more for is skipped; one the plan no longer asks for is dropped.
    const live = plan.filter((query) => previous?.searches[query.q]?.cursor !== null);

    for (const query of plan) {
      const before = previous?.searches[query.q];

      if (before?.cursor === null) {
        searches[query.q] = before;
      }
    }

    for (let at = 0; at < live.length; at += QUERY_PARALLEL) {
      // Batches keep the Source's rate budget from being spent all at once.
      // oxlint-disable-next-line no-await-in-loop
      const results = await Promise.allSettled(
        live.slice(at, at + QUERY_PARALLEL).map(async (query) => {
          const found = await this.search(
            viewer,
            source,
            query.q,
            floor,
            previous?.searches[query.q]
          );

          return { query, page: found.page, state: found.state };
        })
      );

      for (const [index, result] of results.entries()) {
        const query = live[at + index];
        const before = query ? previous?.searches[query.q] : undefined;

        if (result.status === "rejected") {
          // Asked again next time from the same place.
          if (query && before) {
            searches[query.q] = before;
          }

          continue;
        }

        answered += 1;
        searches[result.value.query.q] = result.value.state;
        hidden += result.value.page.hidden;

        for (const post of result.value.page.items) {
          if (!acted.has(post.id) && !seen.has(post.id)) {
            candidates.push({ post, explore: result.value.query.explore });
          }
        }
      }
    }

    const items: ForYouItem[] = rank(rankedFor(ranked, arm), candidates).slice(0, POOL_SIZE);

    if (items.length === 0 && answered === 0 && live.length > 0) {
      throw new SourceError(
        "upstream_unavailable",
        `${source} answered none of the For You searches.`
      );
    }

    for (const item of items) {
      seen.add(item.post.id);
    }

    return { items, hidden, searches, seen: [...seen].slice(-SEEN_MAX) };
  }
}
