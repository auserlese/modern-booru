import {
  makePostId,
  type MediaKind,
  type SourceInfo,
  type Tag,
  type TagCategory,
  type VideoMimeType,
} from "@nocturne/schemas";
import { danbooruQuery } from "@nocturne/query";
import { z } from "zod";

import type {
  ListPostsParams,
  SourceAdapter,
  SourceReads,
  SourceWrites,
  SourcePage,
  SourcePost,
  TagKnowledge,
  UpstreamImage,
  UpstreamVideo,
} from "../adapter";
import { capabilitiesOf } from "../adapter";
import { type RequestContext, type SourceCredential, authResolver, writeAuth, type AuthResolver } from "../credentials";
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

/** Danbooru allows bursts of 10 reads per second and asks for about 1 per second over a long session. */
export const DANBOORU_BUCKET: BucketConfig = { capacity: 10, refillPerSecond: 1 };

const TAG_FIELDS = "name,category,post_count";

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

            return normalized ? [{ post: normalized, similarity: Math.min(100, Math.max(0, score)) }] : [];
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
    const tags = [params.safe && !hasRating ? "rating:g,s" : "", params.query.trim()]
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

  async tagKnowledge(names: readonly string[]): Promise<TagKnowledge> {
    const unique = [...new Set(names)].slice(0, 50);

    if (unique.length === 0) {
      return { aliases: {}, implications: {}, counts: {} };
    }

    const aliasRows = danbooruRelationListSchema.parse(
      await this.request("/tag_aliases.json", {
        "search[antecedent_name_comma]": unique.join(","),
        "search[status]": "active",
        limit: 100,
      })
    );
    const aliases = Object.fromEntries(
      aliasRows.map((row) => [row.antecedent_name, row.consequent_name])
    );
    const canonical = [...new Set(unique.map((name) => aliases[name] ?? name))];
    const counts = Object.fromEntries(
      (await this.tagsByName(canonical)).flatMap((tag) =>
        tag.postCount === null ? [] : [[tag.name, tag.postCount]]
      )
    );

    return { aliases, implications: await this.implicationClosure(canonical), counts };
  }

  /** Follows implications a few levels deep, one request per level; posts carry the whole closure. */
  private async implicationClosure(names: string[]): Promise<Record<string, string[]>> {
    const direct = new Map<string, string[]>();
    let frontier = names;

    for (let depth = 0; depth < 3 && frontier.length > 0; depth++) {
      // Each level asks about the tags the previous level found.
      const rows = danbooruRelationListSchema.parse(
        // oxlint-disable-next-line no-await-in-loop
        await this.request("/tag_implications.json", {
          "search[antecedent_name_comma]": frontier.join(","),
          "search[status]": "active",
          limit: 200,
        })
      );
      const next = new Set<string>();

      for (const row of rows) {
        direct.set(row.antecedent_name, [
          ...(direct.get(row.antecedent_name) ?? []),
          row.consequent_name,
        ]);

        if (!direct.has(row.consequent_name)) {
          next.add(row.consequent_name);
        }
      }

      frontier = [...next];
    }

    const closure = (name: string, seen = new Set<string>()): Set<string> => {
      for (const target of direct.get(name) ?? []) {
        if (!seen.has(target)) {
          seen.add(target);
          closure(target, seen);
        }
      }

      return seen;
    };

    return Object.fromEntries(
      names.flatMap((name) => {
        const implied = [...closure(name)];

        return implied.length > 0 ? [[name, implied]] : [];
      })
    );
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
          "Danbooru only lets anonymous readers search two tags at a time.",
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
