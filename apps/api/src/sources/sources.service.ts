import { uniq } from "es-toolkit";
import { createHash } from "node:crypto";

import { Inject, Injectable } from "@nestjs/common";
import {
  type Post,
  type PostPage,
  type Showcase,
  type SourceId,
  type SourceList,
  type SourceSummary,
  type Tag,
  type TagCategory,
  parsePostId,
  safeRatings,
  showcaseSchema,
} from "@unibooru/schemas";

import { ANONYMOUS, type Viewer } from "../auth/viewer";
import { TagCatalog } from "../catalog/tag-catalog";
import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { type CredentialScope, CredentialVault } from "../credentials/credential-vault";
import { BlacklistService } from "../personal/blacklist.service";
import { SafeModePolicy } from "../preferences/safe-mode";
import {
  type SourcePost,
  sourcePageSchema,
  sourcePostSchema,
  sourceTagListSchema,
  tagKnowledgeSchema,
  type TagKnowledge,
} from "./adapter";
import { cacheKeys, tagCacheKeys } from "./cache-keys";
import type { UpstreamCache } from "./cache";
import type { SourceCredential } from "./credentials";
import { SourceError } from "./errors";
import { relayPath } from "../media/relay-signature";
import { displayRenditions, posterRenditions, thumbRenditions } from "./renditions";
import type { SourceRegistry } from "./registry";
import type { SauceNaoClient } from "./reverse/saucenao";
import { SAUCENAO, SOURCE_REGISTRY, UPSTREAM_CACHE } from "./tokens";
import { type Rendition, sourceMedia, tagSchema } from "@unibooru/schemas";
import { capabilitiesFor, matches, type QueryCapabilities } from "@unibooru/query";
import { planQuery, termTexts, toMatchable } from "./query-plan";
import { inSeconds, TIME_UNIT } from "../platform/duration";

const TTL = {
  page: inSeconds(1, TIME_UNIT.MINUTE),
  post: inSeconds(5, TIME_UNIT.MINUTE),
  tag: inSeconds(1, TIME_UNIT.HOUR),
  showcase: inSeconds(1, TIME_UNIT.HOUR),
  autocomplete: inSeconds(5, TIME_UNIT.MINUTE),
};

export type PostQuery = {
  source: SourceId;
  q: string;
  raw: boolean;
  cursor: string | null;
  limit: number;
};

/**
 * What the showcase shows: general-rated, well liked and at least `absurdres` (3200 px on a side), so the
 * thumbnails are cut from large originals. Checked live against Danbooru as an anonymous reader: with `order:random`
 * the query times out (HTTP 500), and so does any page above about 24 posts. Without a random order the Source answers
 * newest first, so the art is the latest well liked large images and changes as new ones earn their score.
 */
const SHOWCASE_QUERY = "rating:g score:>150 absurdres";

/**
 * Sources whose scores run lower ask for less. Safebooru's newest large images rarely pass 150 (none in its latest
 * 24 when checked); above 20 fills the page.
 */
const SHOWCASE_QUERY_FOR: Partial<Record<SourceId, string>> = {
  safebooru: "rating:g score:>20 absurdres",
};

/** The most the query answers reliably; the art uses 18 and gifs and videos are dropped. */
const SHOWCASE_SIZE = 24;

/** Tag names asked of the Source in one call when reading post counts. */
const TAG_COUNT_BATCH = 40;

/** Upstream pages one request may read to fill a page that local filtering keeps thinning. */
const MAX_UPSTREAM_PAGES = 4;

function keyOf(parts: unknown[]): string {
  return createHash("sha1").update(JSON.stringify(parts)).digest("hex");
}

/** One page of Posts as the API reads them, whole, before the grid's slimmer shape and the viewer's own state go on. */
export type PostListing = Omit<PostPage, "items" | "follow" | "tagCounts"> & { items: Post[] };

/** Facade the controllers use: cache, Safe mode and Renditions around the adapters. */
@Injectable()
export class SourcesService {
  constructor(
    @Inject(SOURCE_REGISTRY) private readonly registry: SourceRegistry,
    @Inject(UPSTREAM_CACHE) private readonly cache: UpstreamCache,
    @Inject(SafeModePolicy) private readonly safeMode: SafeModePolicy,
    @Inject(BlacklistService) private readonly blacklist: BlacklistService,
    @Inject(CredentialVault) private readonly vault: CredentialVault,
    @Inject(SAUCENAO) private readonly sauce: SauceNaoClient | null,
    @Inject(TagCatalog) private readonly catalog: TagCatalog,
    @Inject(ENV) private readonly env: Pick<Env, "MEDIA_RELAY_BASE_URL" | "AUTH_SECRET">
  ) {}

  /** What each Source declares, the same for every visitor. */
  declaredSources(): Omit<SourceSummary, "credential">[] {
    return this.registry.all().map(({ info }) => ({
      id: info.id,
      name: info.name,
      host: info.host,
      auth: info.auth,
      userLabel: info.userLabel,
      hint: info.hint,
      perk: info.perk,
      serverKey: this.registry.hasServerKey(info.id),
      // The server's SauceNAO key gives every Source a reverse image search, which no Source's own API does.
      capabilities:
        this.sauce && !info.capabilities.includes("reverse_search")
          ? [...info.capabilities, "reverse_search" as const]
          : info.capabilities,
    }));
  }

  /** The Sources with the key this visitor connected for each, so one answer says what can be read and what is unlocked. */
  async listSources(viewer: Viewer): Promise<SourceList> {
    const statuses = await this.vault.statuses(
      viewer.credentialSession,
      viewer.account?.id ?? null
    );

    return {
      items: this.declaredSources().map((source) => {
        const mine = statuses.filter((status) => status.source === source.id);

        return Object.assign(source, {
          credential: mine.find((status) => status.storage === "session") ?? mine[0] ?? null,
        });
      }),
      savingEnabled: this.vault.savingEnabled,
    };
  }

  /**
   * "Save & test": one cheap authenticated read through the adapter, uncached. A key the Source refuses throws
   * `forbidden`. It spends the Source's shared rate budget, because nothing yet says the key is real.
   */
  async verifyCredential(source: SourceId, credential: SourceCredential): Promise<void> {
    await this.registry.get(source).listPosts({
      query: "",
      cursor: null,
      limit: 1,
      safe: true,
      context: { credential, untrusted: true },
    });
  }

  /**
   * One page for the UI. Local filtering (a split Query, Safe mode) can drop Posts, so a request reads whole
   * upstream pages, up to a few, until it has enough. The cursor is always the one after the last upstream
   * page read, so nothing is skipped or repeated; a page may still come back short, or empty with a cursor,
   * and the UI keeps loading until the cursor is null.
   */
  async listPosts(
    { source, q, raw, cursor, limit }: PostQuery,
    viewer: Viewer
  ): Promise<PostListing> {
    const adapter = this.registry.get(source);
    const credential = await this.vault.scopeFor(viewer, source);
    const safe = await this.safeMode.isSafe(viewer);
    const plan = await planQuery({
      q,
      raw,
      safe,
      capabilities: capabilitiesFor(adapter.query, credential.context !== undefined),
      knowledge: (names, options) => this.tagKnowledge(source, names, credential, options?.live),
    });
    const blacklist = await this.blacklist.forViewer(viewer);
    const applied = {
      raw: plan.raw,
      upstream: plan.upstream,
      local: termTexts(plan.local),
      safe,
    };

    if (plan.empty) {
      return { items: [], nextCursor: null, applied, hidden: 0 };
    }

    const items: Post[] = [];
    let hidden = 0;
    let next = cursor;

    for (let read = 0; read < MAX_UPSTREAM_PAGES; read++) {
      const at = next;
      // Each read depends on the cursor of the one before.
      // oxlint-disable-next-line no-await-in-loop
      const page = await this.cache.remember(
        `posts:${this.registry.upstreamId(source)}:${credential.scope}:${keyOf([plan.upstream, at, limit, safe])}`,
        TTL.page,
        sourcePageSchema,
        () =>
          adapter.listPosts({
            query: plan.upstream,
            cursor: at,
            limit,
            safe,
            ...(credential.context ? { context: credential.context } : {}),
          })
      );
      // Safe mode is also checked here, whatever the Source did with the text: raw mode can carry its own rating.
      // oxlint-disable-next-line no-await-in-loop
      const kept = (await this.dressed(source, page.items)).filter(
        (post) =>
          (!safe || safeRatings.includes(post.rating)) && matches(toMatchable(post), plan.local)
      );
      let shown = 0;

      for (const post of kept) {
        const mark = blacklist.markFor(source, toMatchable(post));

        if (mark && blacklist.hides) {
          hidden += 1;
        } else {
          items.push(this.toPost(post, mark));
          shown += 1;
        }
      }

      next = page.nextCursor;

      if (!next || items.length >= limit || shown === page.items.length) {
        break;
      }
    }

    return { items, nextCursor: next, applied, hidden };
  }

  /**
   * What makes one viewer's results for a search differ from another's: the Source, the Credential it is read with,
   * Safe mode and, for an Account, its Blacklist. Two viewers with the same scope see the same `listPosts` pages.
   */
  async listingScope(source: SourceId, viewer: Viewer): Promise<string> {
    const [credential, safe] = await Promise.all([
      this.vault.scopeFor(viewer, source),
      this.safeMode.isSafe(viewer),
    ]);

    return keyOf([this.registry.upstreamId(source), credential.scope, safe, viewer.account?.id ?? null]);
  }

  /**
   * The login art, one list for everyone. It is read as an anonymous visitor whoever asks, so no Account's key,
   * Blacklist or Safe mode setting can reach the shared entry, and it is kept for an hour. An empty answer is
   * refused rather than kept: an hour of blank art would outlast the upstream hiccup that caused it.
   */
  showcase(source: SourceId): Promise<Showcase> {
    const q = SHOWCASE_QUERY_FOR[source] ?? SHOWCASE_QUERY;

    return this.cache.remember(
      `showcase:${this.registry.upstreamId(source)}:${keyOf([q, SHOWCASE_SIZE])}`,
      TTL.showcase,
      showcaseSchema,
      async () => {
        const page = await this.listPosts(
          { source, q, raw: false, cursor: null, limit: SHOWCASE_SIZE },
          ANONYMOUS
        );
        const items = page.items.filter((post) => post.kind === "image");

        if (items.length === 0) {
          throw new SourceError(
            "upstream_unavailable",
            `${source} returned no posts for the showcase`
          );
        }

        return { items };
      }
    );
  }

  /** Opening a Post is never refused by the Blacklist; the mark tells the UI why it would be hidden or blurred. */
  async getPost(id: string, viewer: Viewer): Promise<Post> {
    const post = await this.getSourcePost(id, viewer);
    const blacklist = await this.blacklist.forViewer(viewer);
    const [dressed = post] = await this.dressed(post.source, [post]);

    return this.toPost(dressed, blacklist.markFor(post.source, toMatchable(post)));
  }

  /** The Post straight from its Source, bypassing the cache: what a snapshot refresh needs. Throws `not_found` for a deleted Post. */
  async fetchSourcePost(
    source: SourceId,
    nativeId: string,
    viewer: Viewer = ANONYMOUS
  ): Promise<SourcePost> {
    const { context } = await this.vault.scopeFor(viewer, source);

    return this.registry.get(source).getPost(nativeId, context);
  }

  /** The Post as the adapter normalized it, upstream URLs included, from the cache when it can. Server side only. */
  async getSourcePost(id: string, viewer: Viewer): Promise<SourcePost> {
    const parsed = parsePostId(id);

    if (!parsed) {
      throw new SourceError("not_found", "No such post.");
    }

    const adapter = this.registry.get(parsed.source);
    const { context, scope } = await this.vault.scopeFor(viewer, parsed.source);
    const post = await this.cache.remember(
      cacheKeys.post(this.registry.upstreamId(parsed.source), scope, parsed.nativeId),
      TTL.post,
      sourcePostSchema,
      () =>
        adapter.getPost(
          parsed.nativeId,
          context,
          adapter.reads.catalog
            ? { localCounts: (names) => this.catalog.counts(parsed.source, names) }
            : undefined
        )
    );

    // Safe mode hides, it does not reveal that an unsafe post exists.
    if (!safeRatings.includes(post.rating) && (await this.safeMode.isSafe(viewer))) {
      throw new SourceError("not_found", "No such post.");
    }

    return post;
  }

  /**
   * `live` skips the Tag catalog's relations and asks the Source, which a Query asks for once when an implication
   * too young to trust might be what lets it fit. The two answers are cached apart.
   */
  private tagKnowledge(
    source: SourceId,
    names: string[],
    { context, scope }: CredentialScope,
    live = false
  ): Promise<TagKnowledge> {
    const adapter = this.registry.get(source);
    const useCatalog = !live && adapter.reads.relations !== undefined;
    const key = tagCacheKeys.knowledge(
      this.registry.upstreamId(source),
      scope,
      keyOf([names.toSorted(), useCatalog ? "catalog" : "live"])
    );

    return this.cache.remember(
      key.data,
      TTL.tag,
      tagKnowledgeSchema,
      async () => {
        // Read once, so the answer and the choice of local relations agree; null means the catalog could not answer.
        const local = useCatalog ? await this.catalog.relations(source, names) : null;

        return adapter.tagKnowledge(names, context, {
          localCounts: (wanted) => this.catalog.counts(source, wanted),
          ...(local ? { localRelations: () => Promise.resolve(local) } : {}),
        });
      },
      { failureKey: key.failure }
    );
  }

  async getTag(source: SourceId, name: string, viewer: Viewer): Promise<Tag> {
    const adapter = this.registry.get(source);
    const { context, scope } = await this.vault.scopeFor(viewer, source);

    const key = tagCacheKeys.tag(this.registry.upstreamId(source), scope, name);

    return this.cache.remember(key.data, TTL.tag, tagSchema, () => adapter.getTag(name, context), {
      failureKey: key.failure,
    });
  }

  async autocompleteTags(
    source: SourceId,
    prefix: string,
    limit: number,
    viewer: Viewer
  ): Promise<Tag[]> {
    const adapter = this.registry.get(source);
    const { context, scope } = await this.vault.scopeFor(viewer, source);

    const key = tagCacheKeys.autocomplete(
      this.registry.upstreamId(source),
      scope,
      keyOf([prefix, limit])
    );

    return this.cache.remember(
      key.data,
      TTL.autocomplete,
      sourceTagListSchema,
      () => adapter.autocompleteTags(prefix, limit, context),
      { failureKey: key.failure }
    );
  }

  /** The category the Tag catalog gives each of the names it knows on a Source; the rest are absent. */
  tagCategories(source: SourceId, names: readonly string[]): Promise<Record<string, TagCategory>> {
    return this.catalog.categories(source, names);
  }

  /**
   * How many Posts each tag has on the Source, for the names it knows. Read in small batches and kept like any tag
   * lookup; a Source that cannot answer gives fewer names, never an error.
   */
  async tagCounts(
    source: SourceId,
    names: readonly string[],
    viewer: Viewer,
    upstreamLimit = names.length
  ): Promise<Record<string, number>> {
    // The catalog answers what it has for every name; only the first `upstreamLimit` names it misses cost the Source a request.
    const counts = await this.catalog.counts(source, names);
    const missing = names.filter((name) => counts[name] === undefined).slice(0, upstreamLimit);

    if (missing.length === 0) {
      return counts;
    }

    const credential = await this.vault.scopeFor(viewer, source);

    for (let at = 0; at < missing.length; at += TAG_COUNT_BATCH) {
      try {
        // oxlint-disable-next-line no-await-in-loop
        const knowledge = await this.tagKnowledge(
          source,
          missing.slice(at, at + TAG_COUNT_BATCH),
          credential
        );

        Object.assign(counts, knowledge.counts);
      } catch {
        // Counts only sharpen the ranking; without them it still works.
      }
    }

    return counts;
  }

  /**
   * Posts whose tags carry what the Tag catalog knows (category, count). Done after the cache, so a refresh shows at
   * once and no cached page keeps an old category. Sources without a catalog are left alone and cost no query.
   */
  private dressed<T extends { tags: SourcePost["tags"] }>(
    source: SourceId,
    posts: readonly T[]
  ): Promise<T[]> {
    return this.registry.get(source).reads.catalog
      ? this.catalog.dress(source, posts)
      : Promise.resolve([...posts]);
  }

  /** What a search on this Source can carry for this reader: a Credential can lift the tag limit. */
  async queryCapabilitiesFor(source: SourceId, viewer: Viewer): Promise<QueryCapabilities> {
    const { context } = await this.vault.scopeFor(viewer, source);

    return capabilitiesFor(this.registry.get(source).query, context !== undefined);
  }

  isSafe(viewer: Viewer): Promise<boolean> {
    return this.safeMode.isSafe(viewer);
  }

  /**
   * Posts a Source gave for some other purpose (a Pool, a likeness search) as the UI gets them: Safe mode and the
   * Blacklist applied like on a feed, and what they removed counted.
   */
  async present(
    posts: readonly SourcePost[],
    viewer: Viewer
  ): Promise<{ items: Post[]; hidden: number }> {
    const safe = await this.safeMode.isSafe(viewer);
    const blacklist = await this.blacklist.forViewer(viewer);
    const items: Post[] = [];
    let hidden = 0;
    const sources = uniq(posts.map((post) => post.source));
    const dressedById = new Map(
      (
        await Promise.all(
          sources.map((source) =>
            this.dressed(
              source,
              posts.filter((candidate) => candidate.source === source)
            )
          )
        )
      )
        .flat()
        .map((post) => [post.id, post])
    );

    for (const original of posts) {
      const post = dressedById.get(original.id) ?? original;

      if (safe && !safeRatings.includes(post.rating)) {
        hidden += 1;
        continue;
      }

      const mark = blacklist.markFor(post.source, toMatchable(post));

      if (mark && blacklist.hides) {
        hidden += 1;
      } else {
        items.push(this.toPost(post, mark));
      }
    }

    return { items, hidden };
  }

  /** The wire shape of a normalized Post: Renditions (the Source's own files) in place of the adapter's image lists. */
  toPost({ media, ...post }: SourcePost, blacklistedBy: string | null = null): Post {
    const { kind } = post;
    const relayed = sourceMedia[post.source].relay;
    const lists = { thumb: thumbRenditions({ media, kind }), display: displayRenditions({ media }), poster: posterRenditions({ media }) };

    if (media.thumb.length === 0) {
      throw new Error("A post always carries at least one thumb.");
    }

    return {
      ...post,
      video: media.video
        ? { mimeType: media.video.mimeType, url: relayed ? this.relayUrl(post.source, media.video.url) : media.video.url }
        : null,
      blacklistedBy,
      renditions: {
        thumb: this.delivered(relayed, post.source, lists.thumb) ?? [],
        display: this.delivered(relayed, post.source, lists.display) ?? [],
        poster: this.delivered(relayed, post.source, lists.poster),
      },
    };
  }

  /** Where the browser reaches a file the API relays: the upstream URL, signed, so the relay needs no lookup to serve it. */
  private relayUrl(source: SourceId, url: string): string {
    return `${this.env.MEDIA_RELAY_BASE_URL.replace(/\/$/, "")}/${relayPath(this.env.AUTH_SECRET, source, url)}`;
  }

  /** A list as the browser loads it: the Source's own files, or the relay's address for each when the CDN refuses browsers. */
  private delivered(relayed: boolean, source: SourceId, list: Rendition[] | null): Rendition[] | null {
    return relayed && list ? list.map((item) => ({ ...item, url: this.relayUrl(source, item.url) })) : list;
  }
}
