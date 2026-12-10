import { clamp, uniq } from "es-toolkit";
import {
  makePostId,
  type MediaKind,
  type SourceInfo,
  type Tag,
  type TagCategory,
  type VideoMimeType,
} from "@unibooru/schemas";
import { danbooruQuery, type TagRelations } from "@unibooru/query";
import { z } from "zod";

import type {
  ListPostsParams,
  SourceAdapter,
  SourceReads,
  SourceWrites,
  CatalogRelation,
  CatalogTag,
  SourcePage,
  SourcePost,
  TagKnowledge,
  UpstreamImage,
  UpstreamVideo,
} from "../adapter";
import { capabilitiesOf } from "../adapter";
import { type RequestContext, type SourceCredential, authResolver, writeAuth, type AuthResolver } from "../credentials";
import { implicationClosure } from "../shared/relations";
import { decodeCursor, encodeCursor } from "../cursor";
import { commentsOf } from "../shared/comments";
import { upstreamNotesOf } from "../notes";
import { idListPools } from "../shared/pools";
import { attemptWrite } from "../shared/helpers";
import { SourceError } from "../errors";
import type { BucketConfig } from "../limits/token-bucket";
import { type UpstreamClient, UpstreamStatusError } from "../upstream-client";
import {
  type DanbooruPost,
  danbooruAutocompleteSchema,
  danbooruErrorSchema,
  danbooruPostListSchema,
  danbooruPostSchema,
  danbooruRelationListSchema,
  danbooruCatalogRowSchema,
  danbooruRelationRowSchema,
  danbooruTagListSchema,
} from "./danbooru.schemas";

export const DANBOORU_INFO: SourceInfo = {
  id: "danbooru",
  name: "Danbooru",
  siteUrl: "https://danbooru.donmai.us",
  host: "danbooru.donmai.us",
  // Anonymous reading works; a key unlocks writing and the limits of the account's level.
  auth: "optional",
  userLabel: "Username",
  hint: "Create an API key on your Danbooru profile page, under API Keys.",
  perk: "Favorite, vote and comment from here, and the search limits of your account level.",
  capabilities: [],
  supports: ["favorite", "vote", "comment", "comment_read", "notes", "pools", "similar", "reverse_search"],
};

/** Danbooru allows bursts of 10 reads per second and asks for about 1 per second over a long session; 2 sustained keeps browsing from queueing behind itself while staying well under the burst limit. */
export const DANBOORU_BUCKET: BucketConfig = { capacity: 10, refillPerSecond: 2 };

const TAG_FIELDS = "name,category,post_count";
const CATALOG_FIELDS = `id,${TAG_FIELDS}`;
/** The most `/tags.json` returns in a page. */
const CATALOG_PAGE = 1000;

// `before` pages by id (stable, no depth limit) and only works for the default newest-first order.
// Any other order has no id to pivot on, so it pages by number.
const cursorSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("before"), id: z.number().int().positive() }),
  z.object({ kind: z.literal("page"), page: z.number().int().min(2).max(1000) }),
]);
type DanbooruCursor = z.infer<typeof cursorSchema>;

const SORTED_BY_ID = new Set(["id", "id_desc"]);

function ordersByID(query: string): boolean {
  return query
    .split(/\s+/)
    .filter((term) => term.startsWith("order:"))
    .every((term) => SORTED_BY_ID.has(term.slice("order:".length)));
}

function kindOf(extension: string): MediaKind {
  if (extension === "mp4" || extension === "webm") {
    return "video";
  }

  return extension === "gif" ? "gif" : "image";
}

function tagsOf(post: DanbooruPost): Tag[] {
  const groups: [TagCategory, string][] = [
    ["artist", post.tag_string_artist],
    ["copyright", post.tag_string_copyright],
    ["character", post.tag_string_character],
    ["general", post.tag_string_general],
    ["meta", post.tag_string_meta],
  ];

  return groups.flatMap(([category, names]) =>
    names
      .split(" ")
      .filter(Boolean)
      .map((name) => ({ name, category, postCount: null }))
  );
}

function thumbsOf(post: DanbooruPost): UpstreamImage[] {
  const variants = post.media_asset?.variants ?? [];
  const thumbs = variants
    .filter((variant) => /^\d+x\d+$/.test(variant.type))
    .map(({ url, width, height }) => ({ url, width, height }));

  if (thumbs.length > 0) {
    return thumbs.toSorted((a, b) => a.width - b.width);
  }

  return post.preview_file_url ? [{ url: post.preview_file_url, ...fitWithin(post, 180) }] : [];
}

function fitWithin(post: DanbooruPost, box: number) {
  const scale = box / Math.max(post.image_width, post.image_height);

  return {
    width: Math.max(1, Math.round(post.image_width * scale)),
    height: Math.max(1, Math.round(post.image_height * scale)),
  };
}

const VIDEO_MIME: Record<string, VideoMimeType> = { mp4: "video/mp4", webm: "video/webm" };

function variantOf(post: DanbooruPost, type: string): UpstreamImage | undefined {
  return post.media_asset?.variants?.find((variant) => variant.type === type);
}

/** The largest still Danbooru made, for a gif or a video that has no image of its own to show. */
function posterOf(post: DanbooruPost): UpstreamImage[] {
  return thumbsOf(post).slice(-1);
}

function displayOf(post: DanbooruPost, kind: MediaKind): UpstreamImage[] {
  if (kind === "video") {
    return posterOf(post);
  }

  const original = variantOf(post, "original");
  const originalUrl = original?.url ?? post.file_url;
  const originalImage = originalUrl
    ? {
        url: originalUrl,
        width: original?.width ?? post.image_width,
        height: original?.height ?? post.image_height,
      }
    : null;

  // A gif's own file is what animates; the sample, when there is one, is a still.
  if (kind === "gif") {
    return originalImage ? [originalImage] : [];
  }

  const sample = variantOf(post, "sample");

  return [...(sample ? [sample] : []), ...(originalImage ? [originalImage] : [])].map(
    ({ url, width, height }) => ({ url, width, height })
  );
}

function videoOf(post: DanbooruPost): UpstreamVideo | null {
  const mimeType = VIDEO_MIME[post.file_ext];
  const url = variantOf(post, "original")?.url ?? post.file_url;
  const size = post.media_asset?.file_size ?? post.file_size;

  return mimeType && url && size ? { url, mimeType, size } : null;
}

function originOf(post: DanbooruPost): string | null {
  if (post.pixiv_id) {
    return `https://www.pixiv.net/artworks/${post.pixiv_id}`;
  }

  return post.source && /^https?:\/\//.test(post.source) ? post.source : null;
}

/** Null for posts that carry no files for an anonymous reader (banned, gold-only). They are skipped, not errors. */
export function normalizePost(post: DanbooruPost): SourcePost | null {
  const kind = kindOf(post.file_ext);
  const thumb = thumbsOf(post);
  const display = displayOf(post, kind);

  const video = kind === "video" ? videoOf(post) : null;

  if (thumb.length === 0 || display.length === 0 || (kind === "video" && !video)) {
    return null;
  }

  return {
    id: makePostId("danbooru", post.id),
    source: "danbooru",
    sourceId: String(post.id),
    rating: post.rating,
    createdAt: new Date(post.created_at).toISOString(),
    score: post.score,
    favCount: post.fav_count,
    width: post.image_width,
    height: post.image_height,
    kind,
    tags: tagsOf(post),
    originUrl: originOf(post),
    pageUrl: `${DANBOORU_INFO.siteUrl}/posts/${post.id}`,
    duration: kind === "video" ? (post.media_asset?.duration ?? null) : null,
    media: { thumb, display, poster: kind === "image" ? [] : posterOf(post), video },
  };
}

const COMMENT_FIELDS = "id,created_at,score,body,is_deleted,creator[name]";

export class DanbooruAdapter implements SourceAdapter {
  readonly info: SourceInfo;
  readonly query = danbooruQuery;
  readonly writes: SourceWrites;
  readonly reads: SourceReads;
  private readonly authOf: AuthResolver;

  constructor(private readonly client: UpstreamClient, server: SourceCredential | null = null) {
    this.authOf = authResolver("Danbooru", "optional", "danbooru", server);

    // Documented at danbooru.donmai.us/wiki_pages/help:api and in the site's controllers. Repeats converge:
    // a 422 on create means it exists, a 404 on delete means it is gone (assumed from the code, see docs/sources.md).
    this.writes = {
      favorite: (id, on, credential) =>
        attemptWrite(
          "Danbooru",
          () =>
            on
              ? this.client.write("POST", "/favorites.json", { auth: writeAuth(credential), form: { post_id: id } })
              : this.client.write("DELETE", `/favorites/${id}.json`, { auth: writeAuth(credential) }),
          on ? [422] : [404]
        ),
      vote: async (id, value, credential) => {
        const auth = writeAuth(credential);

        // A new direction replaces the old vote only through delete then create, which also keeps repeats safe.
        await attemptWrite("Danbooru", () => this.client.write("DELETE", `/posts/${id}/votes.json`, { auth }), [404]);

        if (value !== 0) {
          await attemptWrite(
            "Danbooru",
            () => this.client.write("POST", `/posts/${id}/votes.json`, { auth, form: { score: value } }),
            [422]
          );
        }
      },
      comment: (id, body, credential) =>
        attemptWrite("Danbooru", () =>
          this.client.write("POST", "/comments.json", {
            auth: writeAuth(credential),
            form: { "comment[post_id]": id, "comment[body]": body },
          })
        ),
    };
    // Documented at /wiki_pages/api:pools (index search `name_contains`, `post_ids` in Pool order), the `notes.json`
    // route in help:api, and the `iqdb_queries` routes. IQDB is read without a key: it spends no account state.
    this.reads = {
      catalog: { incremental: true, scan: (since) => this.scanCatalog(since) },
      relations: { scan: () => this.scanRelations() },
      // `upvote:` and `downvote:` only answer for the account the request signs in as, which is the history's owner.
      history: {
        searches: (login) => ({
          favorites: `ordfav:${login}`,
          upVotes: `upvote:${login}`,
          downVotes: `downvote:${login}`,
        }),
      },
      pools: idListPools({
        source: "danbooru",
        request: (path, params, context) => this.request(path, params, context),
        postsByIds: async (ids, context) =>
          (
            await this.listPosts({
              query: `id:${ids.join(",")}`,
              cursor: null,
              limit: ids.length,
              safe: false,
              ...(context ? { context } : {}),
            })
          ).items,
        searchParams: (q) => ({ "search[is_deleted]": "false", ...(q ? { "search[name_contains]": q } : {}) }),
        idsPerFetch: 100,
      }),
      notes: {
        listNotes: async (nativeId, context) => {
          if (!/^\d+$/.test(nativeId)) {
            throw new SourceError("not_found", "No such post.");
          }

          return upstreamNotesOf(
            await this.request("/notes.json", { "search[post_id]": nativeId, limit: 200 }, context)
          );
        },
      },
      imageSearch: {
        findSimilarImages: async (nativeId) => {
          if (!/^\d+$/.test(nativeId)) {
            throw new SourceError("not_found", "No such post.");
          }

          const rows = z
            .array(z.object({ score: z.number(), post: z.unknown() }))
            .parse(await this.request("/iqdb_queries.json", { "search[post_id]": nativeId, "search[limit]": 10 }, undefined));

          return rows.flatMap(({ score, post }) => {
            const parsed = danbooruPostSchema.safeParse(post);
            const normalized = parsed.success ? normalizePost(parsed.data) : null;

            return normalized ? [{ post: normalized, similarity: clamp(score, 0, 100) }] : [];
          });
        },
      },
    };
    this.info = { ...DANBOORU_INFO, capabilities: capabilitiesOf(this.writes, true, this.reads) };
  }

  async listComments(nativeId: string, context?: RequestContext) {
    if (!/^\d+$/.test(nativeId)) {
      throw new SourceError("not_found", "No such post.");
    }

    return commentsOf(
      await this.request(
        "/comments.json",
        { group_by: "comment", "search[post_id]": nativeId, limit: 50, only: COMMENT_FIELDS },
        context
      )
    );
  }

  async listPosts(params: ListPostsParams): Promise<SourcePage> {
    const cursor = params.cursor ? decodeCursor(params.cursor, cursorSchema) : null;
    const byID = ordersByID(params.query);

    if (cursor && (cursor.kind === "before") !== byID) {
      throw new SourceError("invalid_cursor", "The cursor does not belong to this search.");
    }

    // rating metatags do not count against the anonymous two-tag limit, so Safe mode costs the user nothing.
    // A required rating already in the text is not doubled: two rating metatags are ambiguous upstream.
    const hasRating = /(^|\s)rating:/i.test(params.query);
    const tags = [params.safe && !hasRating ? "rating:g" : "", params.query.trim()]
      .filter(Boolean)
      .join(" ");
    const raw = await this.request("/posts.json", {
      tags,
      limit: params.limit,
      page: cursor ? (cursor.kind === "before" ? `b${cursor.id}` : cursor.page) : undefined,
    }, params.context);
    const posts = danbooruPostListSchema.parse(raw);
    const items = posts.flatMap((post) => normalizePost(post) ?? []);

    return { items, nextCursor: this.nextCursor(posts, cursor, params.limit, byID) };
  }

  async getPost(sourceId: string, context?: RequestContext): Promise<SourcePost> {
    if (!/^\d+$/.test(sourceId)) {
      throw new SourceError("not_found", "No such post.");
    }

    const post = danbooruPostSchema.parse(await this.request(`/posts/${sourceId}.json`, {}, context));
    const normalized = normalizePost(post);

    if (!normalized) {
      throw new SourceError("not_found", "This post is not available.");
    }

    return { ...normalized, tags: await this.withCounts(normalized.tags) };
  }

  async getTag(name: string): Promise<Tag> {
    const [tag] = await this.tagsByName([name]);

    if (!tag) {
      throw new SourceError("not_found", "No such tag.");
    }

    return tag;
  }

  async autocompleteTags(prefix: string, limit: number): Promise<Tag[]> {
    const raw = await this.request("/autocomplete.json", {
      "search[query]": prefix,
      "search[type]": "tag_query",
      limit,
    });

    return danbooruAutocompleteSchema
      .parse(raw)
      .flatMap((entry) =>
        entry.category
          ? [{ name: entry.value, category: entry.category, postCount: entry.post_count ?? null }]
          : []
      );
  }

  async tagKnowledge(
    names: readonly string[],
    _context?: RequestContext,
    options?: {
      localCounts?: (names: string[]) => Promise<Record<string, number>>;
      localRelations?: (names: string[]) => Promise<TagRelations & { deferred: boolean }>;
    }
  ): Promise<TagKnowledge> {
    const unique = uniq(names).slice(0, 50);

    if (unique.length === 0) {
      return { aliases: {}, implications: {}, counts: {} };
    }

    const local = await options?.localRelations?.(unique);
    const aliases = local
      ? { ...local.aliases }
      : Object.fromEntries(
          danbooruRelationListSchema
            .parse(
              await this.request("/tag_aliases.json", {
                "search[antecedent_name_comma]": unique.join(","),
                "search[status]": "active",
                limit: 100,
              })
            )
            .map((row) => [row.antecedent_name, row.consequent_name])
        );
    const canonical = uniq(unique.map((name) => aliases[name] ?? name));
    const counts: Record<string, number> = await (options?.localCounts?.(canonical) ?? {});
    const missing = canonical.filter((name) => counts[name] === undefined);

    if (missing.length > 0) {
      for (const tag of await this.tagsByName(missing)) {
        if (tag.postCount !== null) {
          counts[tag.name] = tag.postCount;
        }
      }
    }

    if (local) {
      return {
        aliases,
        implications: Object.fromEntries(Object.entries(local.implications).map(([name, implied]) => [name, [...implied]])),
        counts,
        ...(local.deferred ? { deferred: true } : {}),
      };
    }

    const implications = await implicationClosure(canonical, async (frontier) =>
      danbooruRelationListSchema.parse(
        await this.request("/tag_implications.json", {
          "search[antecedent_name_comma]": frontier.join(","),
          "search[status]": "active",
          limit: 200,
        })
      )
    );

    return { aliases, implications, counts };
  }

  /**
   * `/tags.json` newest id first, `CATALOG_PAGE` at a time: the `page` parameter stops at 1000 pages, an id bound
   * does not. A full sweep skips empty tags; a delta (`since`) keeps them, so a tag that lost its last Post is seen.
   */
  private async *scanCatalog(since?: Date): AsyncGenerator<CatalogTag[]> {
    let before: number | null = null;

    for (;;) {
      // oxlint-disable-next-line no-await-in-loop
      const raw = await this.request("/tags.json", {
        only: CATALOG_FIELDS,
        limit: CATALOG_PAGE,
        ...(since ? { "search[updated_at]": `>${since.toISOString()}` } : { "search[hide_empty]": "true" }),
        ...(before === null ? {} : { "search[id]": `<${before}` }),
      });
      const rows = Array.isArray(raw) ? raw : null;

      if (!rows) {
        throw new SourceError("upstream_unavailable", "Danbooru sent no tag list.");
      }

      // One odd row must not stop the whole refresh, so rows are read one by one.
      const parsed = rows.flatMap((row) => {
        const result = danbooruCatalogRowSchema.safeParse(row);

        return result.success ? [result.data] : [];
      });

      yield parsed.map((row) => ({
        name: row.name,
        category: row.category,
        postCount: row.post_count,
      }));

      // The cursor comes from the raw page's smallest id; a short page is the end.
      const ids = parsed.map((row) => row.id);

      if (rows.length < CATALOG_PAGE || ids.length === 0) {
        return;
      }

      before = Math.min(...ids);
    }
  }

  /** Every active alias, then every active implication, newest id first by id bound like the tag scan. */
  private async *scanRelations(): AsyncGenerator<CatalogRelation[]> {
    for (const [kind, path] of [
      ["alias", "/tag_aliases.json"],
      ["implication", "/tag_implications.json"],
    ] as const) {
      let before: number | null = null;

      for (;;) {
        // oxlint-disable-next-line no-await-in-loop
        const raw = await this.request(path, {
          only: "id,antecedent_name,consequent_name,created_at",
          limit: CATALOG_PAGE,
          "search[status]": "active",
          ...(before === null ? {} : { "search[id]": `<${before}` }),
        });
        const rows = Array.isArray(raw) ? raw : null;

        if (!rows) {
          throw new SourceError("upstream_unavailable", `Danbooru sent no ${kind} list.`);
        }

        const parsed = rows.flatMap((row) => {
          const result = danbooruRelationRowSchema.safeParse(row);

          return result.success ? [result.data] : [];
        });

        yield parsed.map((row) => ({
          kind,
          antecedent: row.antecedent_name,
          consequent: row.consequent_name,
          createdAt: new Date(row.created_at),
        }));

        const ids = parsed.map((row) => row.id);

        if (rows.length < CATALOG_PAGE || ids.length === 0) {
          break;
        }

        before = Math.min(...ids);
      }
    }
  }

  private nextCursor(
    posts: DanbooruPost[],
    cursor: DanbooruCursor | null,
    limit: number,
    byID: boolean
  ): string | null {
    const last = posts.at(-1);

    // A short page is the end. The cursor comes from the raw page, so skipped posts cannot stall paging.
    if (!last || posts.length < limit) {
      return null;
    }

    if (byID) {
      return encodeCursor({ kind: "before", id: last.id });
    }

    const page = cursor?.kind === "page" ? cursor.page + 1 : 2;

    return page > 1000 ? null : encodeCursor({ kind: "page", page });
  }

  private async withCounts(tags: Tag[]): Promise<Tag[]> {
    if (tags.length === 0) {
      return tags;
    }

    const counts = new Map(
      (await this.tagsByName(tags.map((tag) => tag.name))).map((tag) => [tag.name, tag.postCount])
    );

    return tags.map((tag) => ({ ...tag, postCount: counts.get(tag.name) ?? null }));
  }

  private async tagsByName(names: string[]): Promise<Tag[]> {
    const raw = await this.request("/tags.json", {
      "search[name_comma]": names.join(","),
      only: TAG_FIELDS,
      limit: Math.min(1000, names.length),
    });

    return danbooruTagListSchema
      .parse(raw)
      .map((tag) => ({ name: tag.name, category: tag.category, postCount: tag.post_count }));
  }

  /** Adds Danbooru's meaning for the statuses the shared client leaves to us. */
  private async request(
    path: string,
    params: Record<string, string | number | undefined>,
    context?: RequestContext
  ) {
    const auth = this.authOf(context);

    try {
      return await this.client.getJson(path, params, { auth });
    } catch (error) {
      if (!(error instanceof UpstreamStatusError)) {
        throw error;
      }

      if (error.status === 401 || (error.status === 403 && auth.headers)) {
        throw new SourceError("forbidden", "Danbooru refused the API key.", { cause: error });
      }

      const parsed = danbooruErrorSchema.safeParse(safeJson(error.body));

      if (error.status === 404) {
        throw new SourceError("not_found", "Danbooru has no such resource.", { cause: error });
      }

      if (
        error.status === 422 &&
        parsed.success &&
        parsed.data.error === "PostQuery::TagLimitError"
      ) {
        throw new SourceError(
          "tag_limit_exceeded",
          "Danbooru allows fewer tags in one search at this account level (two without Gold).",
          {
            cause: error,
          }
        );
      }

      throw new SourceError(
        "upstream_unavailable",
        `Danbooru refused the request (${error.status}).`,
        { cause: error }
      );
    }
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
