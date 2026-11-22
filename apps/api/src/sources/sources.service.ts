import { createHash } from "node:crypto";

import { Inject, Injectable } from "@nestjs/common";
import {
  type Post,
  type PostPage,
  type SourceId,
  type SourceList,
  type Tag,
  parsePostId,
  safeRatings,
} from "@nocturne/schemas";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import {
  type SourcePost,
  sourcePageSchema,
  sourcePostSchema,
  sourceTagListSchema,
} from "./adapter";
import type { UpstreamCache } from "./cache";
import { SourceError } from "./errors";
import { DISPLAY_MAX_WIDTH, type RenditionUrlBuilder, THUMB_MAX_WIDTH } from "./imagor";
import type { SourceRegistry } from "./registry";
import { RENDITION_URLS, SOURCE_REGISTRY, UPSTREAM_CACHE } from "./tokens";
import { tagSchema } from "@nocturne/schemas";

const TTL = { page: 60, post: 300, tag: 3600, autocomplete: 300 } as const;

export type PostQuery = { source: SourceId; q: string; cursor: string | null; limit: number };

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
    @Inject(ENV) private readonly env: Pick<Env, "SAFE_MODE_ENFORCED">
  ) {}

  listSources(): SourceList {
    return { items: this.registry.all().map((adapter) => adapter.info) };
  }

  async listPosts({ source, q, cursor, limit }: PostQuery): Promise<PostPage> {
    const adapter = this.registry.get(source);
    const safe = this.env.SAFE_MODE_ENFORCED;
    const page = await this.cache.remember(
      `posts:${source}:${keyOf([q, cursor, limit, safe])}`,
      TTL.page,
      sourcePageSchema,
      () => adapter.listPosts({ query: q, cursor, limit, safe })
    );

    return { items: page.items.map((post) => this.toPost(post)), nextCursor: page.nextCursor };
  }

  async getPost(id: string): Promise<Post> {
    const parsed = parsePostId(id);

    if (!parsed) {
      throw new SourceError("not_found", "No such post.");
    }

    const adapter = this.registry.get(parsed.source);
    const post = await this.cache.remember(
      `post:${parsed.source}:${parsed.nativeId}`,
      TTL.post,
      sourcePostSchema,
      () => adapter.getPost(parsed.nativeId)
    );

    // Safe mode hides, it does not reveal that an unsafe post exists.
    if (this.env.SAFE_MODE_ENFORCED && !safeRatings.includes(post.rating)) {
      throw new SourceError("not_found", "No such post.");
    }

    return this.toPost(post);
  }

  getTag(source: SourceId, name: string): Promise<Tag> {
    const adapter = this.registry.get(source);

    return this.cache.remember(`tag:${source}:${name}`, TTL.tag, tagSchema, () =>
      adapter.getTag(name)
    );
  }

  async autocompleteTags(source: SourceId, prefix: string, limit: number): Promise<Tag[]> {
    const adapter = this.registry.get(source);

    return this.cache.remember(
      `autocomplete:${source}:${keyOf([prefix, limit])}`,
      TTL.autocomplete,
      sourceTagListSchema,
      () => adapter.autocompleteTags(prefix, limit)
    );
  }

  private toPost({ media, ...post }: SourcePost): Post {
    return {
      ...post,
      renditions: {
        thumb: this.urls.renditions(post.source, media.thumb, post.kind, THUMB_MAX_WIDTH),
        display: this.urls.renditions(post.source, media.display, post.kind, DISPLAY_MAX_WIDTH),
      },
    };
  }
}
