import { createHash } from "node:crypto";

import { Inject, Injectable } from "@nestjs/common";
import {
  type Post,
  type PostPage,
  type Showcase,
  type SourceId,
  type SourceList,
  type Tag,
  parsePostId,
  safeRatings,
  showcaseSchema,
} from "@unibooru/schemas";

import { ANONYMOUS, type Viewer } from "../auth/viewer";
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
import { cacheKeys } from "./cache-keys";
import type { UpstreamCache } from "./cache";
import type { SourceCredential } from "./credentials";
import { SourceError } from "./errors";
import { DISPLAY_WIDTHS, POSTER_WIDTHS, type RenditionUrlBuilder, THUMB_WIDTHS } from "./imagor";
import type { SourceRegistry } from "./registry";
import type { SauceNaoClient } from "./reverse/saucenao";
import { RENDITION_URLS, SAUCENAO, SOURCE_REGISTRY, UPSTREAM_CACHE } from "./tokens";
import { tagSchema } from "@unibooru/schemas";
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
 * What the login art shows: general-rated, well liked and at least `absurdres` (3200 px on a side), so the
 * thumbnails are cut from large originals. Checked live against Danbooru as an anonymous reader: with `order:random`
 * the query times out (HTTP 500), and so does any page above about 24 posts. Without a random order the Source answers
 * newest first, so the art is the latest well liked large images and changes as new ones earn their score.
 */
const SHOWCASE_QUERY = "rating:g score:>150 absurdres";

/** The most the query answers reliably; the art uses 18 and gifs and videos are dropped. */
const SHOWCASE_SIZE = 24;

/** Tag names asked of the Source in one call when reading post counts. */
const TAG_COUNT_BATCH = 40;

/** Upstream pages one request may read to fill a page that local filtering keeps thinning. */
const MAX_UPSTREAM_PAGES = 4;

function keyOf(parts: unknown[]): string {
  return createHash("sha1").update(JSON.stringify(parts)).digest("hex");
}

/** Facade the controllers use: cache, Safe mode and Rendition signing around the adapters. */
@Injectable()
export class SourcesService {
  constructor(
    @Inject(SOURCE_REGISTRY) private readonly registry: SourceRegistry,
    @Inject(UPSTREAM_CACHE) private readonly cache: UpstreamCache,
    @Inject(RENDITION_URLS) private readonly urls: RenditionUrlBuilder,
    @Inject(SafeModePolicy) private readonly safeMode: SafeModePolicy,
    @Inject(BlacklistService) private readonly blacklist: BlacklistService,
    @Inject(CredentialVault) private readonly vault: CredentialVault,
    @Inject(SAUCENAO) private readonly sauce: SauceNaoClient | null
  ) {}

  listSources(): SourceList {
    return {
      items: this.registry
        .all()
        .map((adapter) =>
          Object.assign({ serverKey: this.registry.hasServerKey(adapter.info.id) }, adapter.info, {
            // The server's SauceNAO key gives every Source a reverse image search, which no Source's own API does.
            capabilities:
              this.sauce && !adapter.info.capabilities.includes("reverse_search")
                ? [...adapter.info.capabilities, "reverse_search" as const]
                : adapter.info.capabilities,
          })
        ),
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
  async listPosts({ source, q, raw, cursor, limit }: PostQuery, viewer: Viewer): Promise<PostPage> {
    const adapter = this.registry.get(source);
    const credential = await this.vault.scopeFor(viewer, source);
    const safe = await this.safeMode.isSafe(viewer);
    const plan = await planQuery({
      q,
      raw,
      safe,
      capabilities: capabilitiesFor(adapter.query, credential.context !== undefined),
      knowledge: (names) => this.tagKnowledge(source, names, credential),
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
      const kept = page.items.filter(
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
   * The login art, one list for everyone. It is read as an anonymous visitor whoever asks, so no Account's key,
   * Blacklist or Safe mode setting can reach the shared entry, and it is kept for an hour. An empty answer is
   * refused rather than kept: an hour of blank art would outlast the upstream hiccup that caused it.
   */
  showcase(source: SourceId): Promise<Showcase> {
    return this.cache.remember(
      `showcase:${this.registry.upstreamId(source)}:${keyOf([SHOWCASE_QUERY, SHOWCASE_SIZE])}`,
      TTL.showcase,
      showcaseSchema,
      async () => {
        const page = await this.listPosts(
          { source, q: SHOWCASE_QUERY, raw: false, cursor: null, limit: SHOWCASE_SIZE },
          ANONYMOUS
        );
        const items = page.items.filter((post) => post.kind === "image");

        if (items.length === 0) {
          throw new SourceError("upstream_unavailable", `${source} returned no posts for the showcase`);
        }

        return { items };
      }
    );
  }

  /** Opening a Post is never refused by the Blacklist; the mark tells the UI why it would be hidden or blurred. */
  async getPost(id: string, viewer: Viewer): Promise<Post> {
    const post = await this.getSourcePost(id, viewer);
    const blacklist = await this.blacklist.forViewer(viewer);

    return this.toPost(post, blacklist.markFor(post.source, toMatchable(post)));
  }

  /** The Post straight from its Source, bypassing the cache: what a snapshot refresh needs. Throws `not_found` for a deleted Post. */
  async fetchSourcePost(source: SourceId, nativeId: string, viewer: Viewer = ANONYMOUS): Promise<SourcePost> {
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
      () => adapter.getPost(parsed.nativeId, context)
    );

    // Safe mode hides, it does not reveal that an unsafe post exists.
    if (!safeRatings.includes(post.rating) && (await this.safeMode.isSafe(viewer))) {
      throw new SourceError("not_found", "No such post.");
    }

    return post;
  }

  private tagKnowledge(
    source: SourceId,
    names: string[],
    { context, scope }: CredentialScope
  ): Promise<TagKnowledge> {
    const adapter = this.registry.get(source);

    return this.cache.remember(
      `knowledge:${this.registry.upstreamId(source)}:${scope}:${keyOf(names.toSorted())}`,
      TTL.tag,
      tagKnowledgeSchema,
      () => adapter.tagKnowledge(names, context)
    );
  }

  async getTag(source: SourceId, name: string, viewer: Viewer): Promise<Tag> {
    const adapter = this.registry.get(source);
    const { context, scope } = await this.vault.scopeFor(viewer, source);

    return this.cache.remember(`tag:${this.registry.upstreamId(source)}:${scope}:${name}`, TTL.tag, tagSchema, () =>
      adapter.getTag(name, context)
    );
  }

  async autocompleteTags(
    source: SourceId,
    prefix: string,
    limit: number,
    viewer: Viewer
  ): Promise<Tag[]> {
    const adapter = this.registry.get(source);
    const { context, scope } = await this.vault.scopeFor(viewer, source);

    return this.cache.remember(
      `autocomplete:${this.registry.upstreamId(source)}:${scope}:${keyOf([prefix, limit])}`,
      TTL.autocomplete,
      sourceTagListSchema,
      () => adapter.autocompleteTags(prefix, limit, context)
    );
  }

  /**
   * How many Posts each tag has on the Source, for the names it knows. Read in small batches and kept like any tag
   * lookup; a Source that cannot answer gives fewer names, never an error.
   */
  async tagCounts(source: SourceId, names: readonly string[], viewer: Viewer): Promise<Record<string, number>> {
    const credential = await this.vault.scopeFor(viewer, source);
    const counts: Record<string, number> = {};

    for (let at = 0; at < names.length; at += TAG_COUNT_BATCH) {
      try {
        // oxlint-disable-next-line no-await-in-loop
        const knowledge = await this.tagKnowledge(source, names.slice(at, at + TAG_COUNT_BATCH), credential);

        Object.assign(counts, knowledge.counts);
      } catch {
        // Counts only sharpen the ranking; without them it still works.
      }
    }

    return counts;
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
  async present(posts: readonly SourcePost[], viewer: Viewer): Promise<{ items: Post[]; hidden: number }> {
    const safe = await this.safeMode.isSafe(viewer);
    const blacklist = await this.blacklist.forViewer(viewer);
    const items: Post[] = [];
    let hidden = 0;

    for (const post of posts) {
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

  /** The wire shape of a normalized Post: signed Renditions in place of the Source's image URLs. */
  toPost({ media, ...post }: SourcePost, blacklistedBy: string | null = null): Post {
    const { source, kind } = post;
    const [smallest] = media.thumb;

    if (!smallest) {
      throw new Error("A post always carries at least one thumb.");
    }

    return {
      ...post,
      video: media.video ? { mimeType: media.video.mimeType } : null,
      blacklistedBy,
      renditions: {
        thumb: this.urls.renditions(source, media.thumb, "still", THUMB_WIDTHS),
        // A gif is the one kind whose display image moves; a video's display image is its poster.
        display: this.urls.renditions(
          source,
          media.display,
          kind === "gif" ? "animated" : "still",
          DISPLAY_WIDTHS
        ),
        displayAvif:
          kind === "image"
            ? this.urls.renditions(source, media.display, "avif", DISPLAY_WIDTHS)
            : null,
        poster:
          media.poster.length > 0
            ? this.urls.renditions(source, media.poster, "still", POSTER_WIDTHS)
            : null,
        placeholder: this.urls.placeholder(source, smallest),
      },
    };
  }
}
