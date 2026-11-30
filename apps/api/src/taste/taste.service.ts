import { createHash } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  type ForYouItem,
  type ForYouPage,
  type Post,
  type SourceId,
  TASTE_MIN_LIKES,
  type TasteProfile,
  type TasteTag,
  forYouItemSchema,
} from "@unibooru/schemas";
import { and, count, eq, isNull, max, sql } from "drizzle-orm";
import { z } from "zod";

import type { Viewer } from "../auth/viewer";
import type { Database } from "../db/db.module";
import { forYouPicks, postActions } from "../db/schema";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";
import { DB } from "../db/tokens";
import type { UpstreamCache } from "../sources/cache";
import { SourceError } from "../sources/errors";
import { UPSTREAM_CACHE } from "../sources/tokens";
import { SourcesService } from "../sources/sources.service";
import {
  buildModel,
  type Candidate,
  MAX_QUERY_TAGS,
  planQueries,
  rank,
  type Rated,
  summarize,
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
/** How many tags the Source may be asked about when the catalog lacks their counts: the strongest likes and dislikes. */
const RARITY_UPSTREAM_TAGS = 200;
const MODEL_TTL_MS = inMilliseconds(5, TIME_UNIT.MINUTE);
const MODEL_CACHE_MAX = 32;
/**
 * The lowest post score a search asks for, per Source. These are guesses from how scores usually run, not measurements,
 * so a search that finds fewer than `MIN_FLOORED_RESULTS` Posts with the floor is asked again without it.
 */
const QUALITY_FLOOR: Partial<Record<SourceId, number>> = { danbooru: 10, gelbooru: 5, e621: 15, yandere: 10, konachan: 5 };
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
  searches: z.record(z.string(), z.object({ mode: z.enum(["floor", "plain"]), cursor: z.string().nullable() })),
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

const exhausted = (pool: Pool) => Object.values(pool.searches).every((search) => search.cursor === null);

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

const toTasteTags = (tags: readonly { name: string; category: TasteTag["category"] }[]): TasteTag[] =>
  tags.map(({ name, category }) => ({ name, category }));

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
    { version: string; expiresAt: number; model: TasteModel; acted: ReadonlySet<string> }
  >();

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
      { favorite: 0 | 1; vote: -1 | 0 | 1; quality: boolean; at: Date | null; tags: TasteTag[] | null }
    >();

    for (const row of rows) {
      const entry = byPost.get(row.postId) ?? { favorite: 0, vote: 0, quality: false, at: null, tags: null };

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
  private async withSourceRarity(viewer: Viewer, source: SourceId, model: TasteModel): Promise<TasteModel> {
    const names = [...model.affinities.values()]
      .toSorted((a, b) => Math.abs(b.affinity) - Math.abs(a.affinity))
      .map((affinity) => affinity.name);

    return withRarity(model, await this.sources.tagCounts(source, names, viewer, RARITY_UPSTREAM_TAGS));
  }

  private async readTags(viewer: Viewer, accountId: string, postId: string): Promise<TasteTag[] | null> {
    try {
      const post = await this.sources.getSourcePost(postId, viewer);
      const tags = toTasteTags(post.tags);

      await this.db
        .update(postActions)
        .set({ tags })
        .where(and(eq(postActions.accountId, accountId), eq(postActions.postId, postId), isNull(postActions.tags)));

      return tags;
    } catch (error) {
      // A deleted Post or a Source that is down: try again on a later request.
      this.log.debug(`tags of ${postId} not read back: ${String(error)}`);

      return null;
    }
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
    source: SourceId
  ): Promise<{ model: TasteModel; acted: ReadonlySet<string> }> {
    const key = `${accountId}:${source}`;
    const version = await this.ratingsVersion(accountId, source);
    const kept = this.models.get(key);

    if (kept?.version === version && kept.expiresAt > Date.now()) {
      this.models.delete(key);
      this.models.set(key, kept);

      return kept;
    }

    const { rated, acted } = await this.rating(viewer, accountId, source);
    const entry = { version, expiresAt: Date.now() + MODEL_TTL_MS, model: buildModel(rated), acted };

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

  async profile(viewer: Viewer, accountId: string, source: SourceId): Promise<TasteProfile> {
    const kept = await this.modelOf(viewer, accountId, source);
    const model = await this.withSourceRarity(viewer, source, kept.model);
    const { likes, dislikes } = summarize(model, PROFILE_TAGS);

    return {
      liked: model.liked,
      disliked: model.disliked,
      ready: model.liked >= TASTE_MIN_LIKES,
      likes,
      dislikes,
    };
  }

  async page(
    viewer: Viewer,
    accountId: string,
    { cursor, limit, seed, source }: { cursor: string | null; limit: number; seed: string; source: SourceId }
  ): Promise<ForYouListing> {
    const start = parseCursor(cursor);
    const { model, acted } = await this.modelOf(viewer, accountId, source);

    if (model.liked < TASTE_MIN_LIKES) {
      return { items: [], nextCursor: null, ready: false, hidden: 0, why: {} };
    }

    const safe = await this.sources.isSafe(viewer);
    const taken: ForYouItem[] = [];
    let generation = start.generation;
    let offset = start.offset;
    let hidden = 0;
    let builds = 0;
    let pool: Pool | null = null;

    while (taken.length < limit) {
      // oxlint-disable-next-line no-await-in-loop
      pool = await this.generation(viewer, model, acted, { accountId, source, safe, seed, generation }, builds < MAX_BUILDS_PER_PAGE);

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

    await this.recordPicks(accountId, source, taken);

    const more = pool !== null && (offset < pool.items.length || !exhausted(pool));
    const next = pool !== null && offset >= pool.items.length ? `${generation + 1}.0` : `${generation}.${offset}`;

    return {
      items: taken.map((item) => item.post),
      nextCursor: more ? next : null,
      ready: true,
      hidden,
      why: Object.fromEntries(taken.map((item) => [item.post.id, { because: item.because, explore: item.explore }])),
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
    at: { accountId: string; source: SourceId; safe: boolean; seed: string; generation: number },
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

    const previous = at.generation === 0 ? null : await this.cache.peek(key(at.generation - 1), poolSchema);

    if (at.generation > 0 && !previous) {
      return null;
    }

    const flight = this.build(viewer, model, acted, at.source, at.safe, `${at.accountId}:${at.seed}`, previous)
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

  /** Notes that these Posts were served, and whether each was an exploration pick, so likes can be counted per kind of pick later. */
  private async recordPicks(
    accountId: string,
    source: SourceId,
    items: readonly { post: { id: string }; explore: boolean }[]
  ): Promise<void> {
    if (items.length === 0) {
      return;
    }

    await this.db
      .insert(forYouPicks)
      .values(items.map((item) => ({ accountId, postId: item.post.id, source, explore: item.explore })))
      .onConflictDoNothing();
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
    previous: Pool | null
  ): Promise<Pool> {
    const caps = await this.sources.queryCapabilitiesFor(source, viewer);
    const floor = QUALITY_FLOOR[source];
    // A score term takes a tag slot on Sources where it is not free.
    const floorTerms = floor === undefined || caps.freeMetatags.includes("score") ? 0 : 1;
    const maxTags =
      caps.tagLimit === null ? MAX_QUERY_TAGS : Math.max(1, caps.tagLimit - (safe ? SAFE_MODE_TERMS : 0) - floorTerms);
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
          const found = await this.search(viewer, source, query.q, floor, previous?.searches[query.q]);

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

    const items: ForYouItem[] = rank(ranked, candidates).slice(0, POOL_SIZE);

    if (items.length === 0 && answered === 0 && live.length > 0) {
      throw new SourceError("upstream_unavailable", `${source} answered none of the For You searches.`);
    }

    for (const item of items) {
      seen.add(item.post.id);
    }

    return { items, hidden, searches, seen: [...seen].slice(-SEEN_MAX) };
  }
}
