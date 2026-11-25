import { createHash } from "node:crypto";

import { Inject, Injectable } from "@nestjs/common";
import {
  type MoreFromArtist,
  type NoteList,
  type Pool,
  type PoolPage,
  type PoolPosts,
  type ReverseMatch,
  type ReverseProvider,
  type ReverseSearch,
  type SimilarPosts,
  type SourceId,
  type Tag,
  parsePoolId,
  reverseMatchSchema,
} from "@nocturne/schemas";
import { z } from "zod";

import type { Viewer } from "../auth/viewer";
import { CredentialVault } from "../credentials/credential-vault";
import {
  type SourcePool,
  type SourcePost,
  sourcePoolPageSchema,
  sourcePoolPostsSchema,
  sourcePoolSchema,
  sourcePostSchema,
  upstreamNoteListSchema,
} from "./adapter";
import type { UpstreamCache } from "./cache";
import { SourceError } from "./errors";
import { toPercentNotes } from "./notes";
import type { SourceRegistry } from "./registry";
import type { OutsideMatch, SauceNaoClient } from "./reverse/saucenao";
import { SourcesService } from "./sources.service";
import { SAUCENAO, SOURCE_REGISTRY, UPSTREAM_CACHE } from "./tokens";
import { inSeconds, TIME_UNIT } from "../platform/duration";

const TTL = {
  pools: inSeconds(5, TIME_UNIT.MINUTE),
  pool: inSeconds(5, TIME_UNIT.MINUTE),
  poolPosts: inSeconds(2, TIME_UNIT.MINUTE),
  notes: inSeconds(10, TIME_UNIT.MINUTE),
  reverse: inSeconds(1, TIME_UNIT.DAY),
};

/** How many Tags a likeness search ranks by at most, and how many Posts it reads to rank. */
const SIMILAR_BASIS = 5;
const SIMILAR_READ = 40;
export const SIMILAR_LIMIT = 12;

const keyOf = (parts: unknown[]) => createHash("sha1").update(JSON.stringify(parts)).digest("hex");

/** A tag that can ride in a Query as a plain term: nothing the parser would read as a metatag, a wildcard, an operator or a quote. */
const plainTag = (tag: Tag) => !/[:*~"\s,]/.test(tag.name) && !tag.name.startsWith("-");

const unsupported = (name: string, what: string) =>
  new SourceError("unsupported_capability", `${name} does not give out ${what} through its API.`);

const outsideMatchSchema = reverseMatchSchema.omit({ thumbnail: true });
const cachedSauceSchema = z.array(outsideMatchSchema.extend({ provider: z.literal("saucenao") }));
const cachedIqdbSchema = z.array(z.object({ post: sourcePostSchema, similarity: z.number() }));

/** Pools, notes, likeness and reverse image search, built on the adapters' read members and the Posts feed. */
@Injectable()
export class ExtrasService {
  constructor(
    @Inject(SOURCE_REGISTRY) private readonly registry: SourceRegistry,
    @Inject(UPSTREAM_CACHE) private readonly cache: UpstreamCache,
    @Inject(CredentialVault) private readonly vault: CredentialVault,
    @Inject(SourcesService) private readonly sources: SourcesService,
    @Inject(SAUCENAO) private readonly sauce: SauceNaoClient | null
  ) {}

  // ---- Pools

  async listPools(
    source: SourceId,
    params: { q: string; cursor: string | null; limit: number },
    viewer: Viewer
  ): Promise<PoolPage> {
    const adapter = this.registry.get(source);
    const { pools } = adapter.reads;

    if (!pools) {
      throw unsupported(adapter.info.name, "pools");
    }

    const { context, scope } = await this.vault.scopeFor(viewer, source);
    const page = await this.cache.remember(
      `pools:${this.registry.upstreamId(source)}:${scope}:${keyOf([params])}`,
      TTL.pools,
      sourcePoolPageSchema,
      () => pools.listPools({ ...params, ...(context ? { context } : {}) })
    );
    const covers = await this.coversOf(page.items, viewer);

    return { items: page.items.map((pool) => this.toPool(pool, covers)), nextCursor: page.nextCursor };
  }

  async getPool(id: string, viewer: Viewer): Promise<Pool> {
    const pool = await this.sourcePool(id, viewer);

    return this.toPool(pool, await this.coversOf([pool], viewer));
  }

  async listPoolPosts(
    id: string,
    params: { cursor: string | null; limit: number },
    viewer: Viewer
  ): Promise<PoolPosts> {
    const parsed = this.parsePool(id);
    const { pools } = this.registry.get(parsed.source).reads;
    const pool = await this.sourcePool(id, viewer);

    if (!pools) {
      throw unsupported(this.registry.get(parsed.source).info.name, "pools");
    }

    const { context, scope } = await this.vault.scopeFor(viewer, parsed.source);
    const page = await this.cache.remember(
      `pool-posts:${this.registry.upstreamId(parsed.source)}:${scope}:${parsed.nativeId}:${keyOf([params])}`,
      TTL.poolPosts,
      sourcePoolPostsSchema,
      () => pools.listPoolPosts(parsed.nativeId, { ...params, ...(context ? { context } : {}) })
    );
    const shown = await this.sources.present(page.items, viewer);

    return {
      items: shown.items,
      nextCursor: page.nextCursor,
      pool: this.toPool(pool, await this.coversOf([pool], viewer)),
      offset: page.offset,
      hidden: shown.hidden,
    };
  }

  private parsePool(id: string) {
    const parsed = parsePoolId(id);

    if (!parsed) {
      throw new SourceError("not_found", "No such pool.");
    }

    return parsed;
  }

  private async sourcePool(id: string, viewer: Viewer): Promise<SourcePool> {
    const parsed = this.parsePool(id);
    const adapter = this.registry.get(parsed.source);
    const { pools } = adapter.reads;

    if (!pools) {
      throw unsupported(adapter.info.name, "pools");
    }

    const { context, scope } = await this.vault.scopeFor(viewer, parsed.source);

    return this.cache.remember(`pool:${this.registry.upstreamId(parsed.source)}:${scope}:${parsed.nativeId}`, TTL.pool, sourcePoolSchema, () =>
      pools.getPool(parsed.nativeId, context)
    );
  }

  /** Covers are signed Posts, so Safe mode and the Blacklist decide which ones a viewer may see. */
  private async coversOf(pools: readonly SourcePool[], viewer: Viewer): Promise<Map<string, Pool["cover"]>> {
    const { items } = await this.sources.present(
      pools.flatMap((pool) => (pool.cover ? [pool.cover] : [])),
      viewer
    );
    const shown = new Map(items.map((post) => [post.id, post]));

    return new Map(pools.map((pool) => [pool.id, pool.cover ? (shown.get(pool.cover.id) ?? null) : null]));
  }

  private toPool(pool: SourcePool, covers: Map<string, Pool["cover"]>): Pool {
    return { ...pool, cover: covers.get(pool.id) ?? null };
  }

  // ---- Notes

  async listNotes(id: string, viewer: Viewer): Promise<NoteList> {
    const post = await this.sources.getSourcePost(id, viewer);
    const adapter = this.registry.get(post.source);
    const { notes } = adapter.reads;

    if (!notes) {
      throw unsupported(adapter.info.name, "translation notes");
    }

    const { context, scope } = await this.vault.scopeFor(viewer, post.source);
    const upstream = await this.cache.remember(
      `notes:${this.registry.upstreamId(post.source)}:${scope}:${post.sourceId}`,
      TTL.notes,
      upstreamNoteListSchema,
      () => notes.listNotes(post.sourceId, context)
    );

    // A note's pixels are the original image's, which is the size the Source reports for the Post.
    return { postId: post.id, items: toPercentNotes(upstream, { width: post.width, height: post.height }) };
  }

  // ---- Likeness

  /** Posts that share the rarest Tags of this one, most shared first. Uses the same Query path and cache as the feed. */
  async similar(id: string, limit: number, viewer: Viewer): Promise<SimilarPosts> {
    const post = await this.sources.getSourcePost(id, viewer);
    const candidates = this.basisOf(post);

    // Each Source says how many terms it takes from a reader, so the search starts at that many instead of
    // paying a rejected request per size on the way down.
    const tagLimit = this.registry.get(post.source).query.tagLimit ?? SIMILAR_BASIS;
    const largest = Math.min(SIMILAR_BASIS, tagLimit);

    for (const size of [largest, ...[3, 2, 1].filter((fewer) => fewer < largest)]) {
      const basis = candidates.slice(0, size);

      if (basis.length === 0) {
        break;
      }

      try {
        // oxlint-disable-next-line no-await-in-loop
        const page = await this.sources.listPosts(
          { source: post.source, q: basis.map((tag) => `~${tag}`).join(" "), raw: false, cursor: null, limit: SIMILAR_READ },
          viewer
        );
        const rank = new Set(basis);
        const items = page.items
          .filter((candidate) => candidate.id !== post.id)
          .map((candidate) => ({
            post: candidate,
            shared: candidate.tags.filter((tag) => rank.has(tag.name)).length,
          }))
          .filter((entry) => entry.shared > 0)
          .toSorted((a, b) => b.shared - a.shared || b.post.score - a.post.score)
          .slice(0, limit);

        return { basis, items };
      } catch (error) {
        // A Source that takes few tags from a reader gets the same search with fewer of them.
        if (!(error instanceof SourceError) || !["tag_limit_exceeded", "unsupported_query"].includes(error.code)) {
          throw error;
        }
      }
    }

    return { basis: [], items: [] };
  }

  /** The Post's own Tags that can anchor a search, rarest first: artists and meta bookkeeping out, unknown counts last. */
  private basisOf(post: SourcePost): string[] {
    return post.tags
      .filter((tag) => tag.category !== "artist" && tag.category !== "meta" && plainTag(tag))
      .map((tag, index) => ({ tag, index }))
      .toSorted(
        (a, b) =>
          (a.tag.postCount ?? Number.MAX_SAFE_INTEGER) - (b.tag.postCount ?? Number.MAX_SAFE_INTEGER) ||
          a.index - b.index
      )
      .map(({ tag }) => tag.name);
  }

  async moreFromArtist(id: string, limit: number, viewer: Viewer): Promise<MoreFromArtist> {
    const post = await this.sources.getSourcePost(id, viewer);
    const artist = post.tags.find((tag) => tag.category === "artist" && plainTag(tag))?.name ?? null;

    if (!artist) {
      return { artist: null, items: [] };
    }

    const page = await this.sources.listPosts(
      { source: post.source, q: artist, raw: false, cursor: null, limit: limit + 1 },
      viewer
    );

    return { artist, items: page.items.filter((candidate) => candidate.id !== post.id).slice(0, limit) };
  }

  // ---- Reverse image search

  /**
   * Matches for the Post's own original image, asked of the providers that can: the Source's own IQDB and, when
   * the server has a key, SauceNAO. The image URL comes from the adapter by PostId, never from the client, and no
   * Account's Credential is sent to either. Results are kept a day; Safe mode and the Blacklist apply on the way out.
   */
  async reverseSearch(id: string, viewer: Viewer): Promise<ReverseSearch> {
    const post = await this.sources.getSourcePost(id, viewer);
    const adapter = this.registry.get(post.source);
    const { imageSearch } = adapter.reads;

    if (!imageSearch && !this.sauce) {
      throw new SourceError(
        "reverse_search_unavailable",
        `No reverse image search is set up for ${adapter.info.name}. Ask the server's owner to add a SauceNAO key.`
      );
    }

    const safe = await this.sources.isSafe(viewer);
    const answered: ReverseProvider[] = [];
    const failures: SourceError[] = [];
    const matches: ReverseMatch[] = [];

    if (imageSearch) {
      try {
        const found = await this.cache.remember(
          `reverse:iqdb:${this.registry.upstreamId(post.source)}:${post.sourceId}`,
          TTL.reverse,
          cachedIqdbSchema,
          () => imageSearch.findSimilarImages(post.sourceId)
        );
        const shown = await this.sources.present(
          found.filter((match) => match.post.id !== post.id).map((match) => match.post),
          viewer
        );
        const byId = new Map(shown.items.map((shownPost) => [shownPost.id, shownPost]));

        for (const { post: match, similarity } of found) {
          const shownPost = byId.get(match.id);

          if (shownPost) {
            matches.push({
              provider: "iqdb",
              sourceName: adapter.info.name,
              url: match.pageUrl,
              similarity,
              thumbnail: shownPost.renditions.thumb[0] ?? null,
              width: match.width,
              height: match.height,
            });
          }
        }

        answered.push("iqdb");
      } catch (error) {
        failures.push(this.asSourceError(error));
      }
    }

    if (this.sauce) {
      try {
        const imageUrl = this.originalUrlOf(post);
        const found = await this.cache.remember(
          `reverse:saucenao:${this.registry.upstreamId(post.source)}:${post.sourceId}:${safe}`,
          TTL.reverse,
          cachedSauceSchema,
          () => (this.sauce ? this.sauce.search(imageUrl, { safe }) : Promise.resolve([]))
        );

        matches.push(...found.map((match: OutsideMatch) => Object.assign({}, match, { thumbnail: null })));
        answered.push("saucenao");
      } catch (error) {
        failures.push(this.asSourceError(error));
      }
    }

    // One provider failing does not hide what the other found; all of them failing is the request failing.
    if (answered.length === 0 && failures[0]) {
      throw failures[0];
    }

    return { providers: answered, items: matches.toSorted((a, b) => b.similarity - a.similarity) };
  }

  private asSourceError(error: unknown): SourceError {
    return error instanceof SourceError ? error : new SourceError("upstream_unavailable", "The search failed.", { cause: error });
  }

  /** The biggest still the Source has for the Post, which is what a likeness search should look at. */
  private originalUrlOf(post: SourcePost): string {
    const [original] = (post.media.display.length > 0 ? post.media.display : post.media.thumb).toSorted(
      (a, b) => b.width - a.width
    );

    if (!original) {
      throw new SourceError("not_found", "This post has no image to search with.");
    }

    return original.url;
  }
}
