import { chunk, uniq } from "es-toolkit";
import { e621Query, type TagRelations } from "@unibooru/query";
import {
  makePostId,
  type MediaKind,
  type SourceInfo,
  type Tag,
  type TagCategory,
} from "@unibooru/schemas";
import { z } from "zod";

import type {
  CatalogRelation,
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
import { authResolver, type AuthResolver, type RequestContext, type SourceCredential, writeAuth } from "../credentials";
import { commentsOf } from "../shared/comments";
import { upstreamNotesOf } from "../notes";
import { implicationClosure } from "../shared/relations";
import { idListPools } from "../shared/pools";
import { attemptWrite } from "../shared/helpers";
import { decodeCursor, encodeCursor } from "../cursor";
import { SourceError } from "../errors";
import type { BucketConfig } from "../limits/token-bucket";
import { VIDEO_MIME, extensionOf, kindOfExtension, notFound, safeJson } from "../shared/helpers";
import { type UpstreamClient, UpstreamStatusError } from "../upstream-client";
import { scanE621Export } from "./e621.export";
import {
  type E621Post,
  e621AutocompleteSchema,
  e621ErrorSchema,
  e621PostListSchema,
  e621SinglePostSchema,
  e621RelationListSchema,
  e621RelationRowSchema,
  e621TagListSchema,
} from "./e621.schemas";

export const E621_INFO: SourceInfo = {
  id: "e621",
  name: "e621",
  siteUrl: "https://e621.net",
  host: "e621.net",
  auth: "optional",
  userLabel: "Username",
  hint: "Create an API key under Account, My profile, Manage API Keys on e621.",
  perk: "Posts that e621 only shows to logged-in readers.",
  capabilities: [],
  supports: ["favorite", "vote", "comment", "comment_read", "notes", "pools", "similar", "reverse_search"],
};

/** e621: "a hard limit of 2 requests per second", with 503 as the answer past it. Sustained use at 1 per second is the polite reading of its docs. */
export const E621_BUCKET: BucketConfig = { capacity: 2, refillPerSecond: 1 };

/** The statuses e621 uses for "slow down": 429 for endpoint limits and 503 for the 2 requests per second cap. */
export const E621_RATE_LIMITED = [503];

// `b<id>` pages by id (stable, no depth limit) and only for the default newest-first order; `page` is capped at 750.
const cursorSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("before"), id: z.number().int().positive() }),
  z.object({ kind: z.literal("page"), page: z.number().int().min(2).max(750) }),
]);
type E621Cursor = z.infer<typeof cursorSchema>;

/** e621 refuses /tags/autocomplete.json for a prefix shorter than this (400 "bad request"). */
const AUTOCOMPLETE_MIN = 3;
const MAX_LIMIT = 320;
const TAG_LOOKUP_CHUNK = 100;
/** Rows one relation lookup may return (e621 allows up to 320). */
const RELATION_LIMIT = 200;
/** A relations sweep reads the most e621 gives per request. */
const RELATION_SWEEP_PAGE = 320;

function ordersByID(query: string): boolean {
  return query
    .split(/\s+/)
    .filter((term) => term.startsWith("order:"))
    .every((term) => term === "order:id_desc");
}

const CATEGORY_GROUPS: [keyof E621Post["tags"], TagCategory][] = [
  ["artist", "artist"],
  ["copyright", "copyright"],
  ["character", "character"],
  ["general", "general"],
  ["species", "general"],
  ["lore", "general"],
  ["meta", "meta"],
  ["contributor", "meta"],
  ["invalid", "meta"],
];

function tagsOf(post: E621Post): Tag[] {
  return CATEGORY_GROUPS.flatMap(([group, category]) =>
    post.tags[group].map((name) => ({ name, category, postCount: null }))
  );
}

function originOf(post: E621Post): string | null {
  return post.sources.find((source) => /^https?:\/\//.test(source)) ?? null;
}

/** e621 can send a site path instead of a CDN URL for a file. Only an absolute http(s) URL is a file we can load. */
function cdnUrl(url: string | null): string | null {
  return url && /^https?:\/\//i.test(url) && URL.canParse(url) ? url : null;
}

/** Null for posts this reader cannot see the file of (deleted, or behind a login). They are skipped, not errors. */
export function normalizePost(post: E621Post): SourcePost | null {
  const { file, preview, sample } = post;
  const fileUrl = cdnUrl(file.url);
  const previewUrl = cdnUrl(preview.url);
  const sampleUrl = cdnUrl(sample.url);

  if (!fileUrl || post.flags?.deleted) {
    return null;
  }

  const kind: MediaKind = kindOfExtension(file.ext);
  // A video's sample is the still used as its poster; a sample that is itself a video file is no still.
  const still: UpstreamImage | null =
    sample.has && sampleUrl && sample.width && sample.height && kindOfExtension(extensionOf(sampleUrl)) === "image"
      ? { url: sampleUrl, width: sample.width, height: sample.height }
      : null;
  const thumb: UpstreamImage | null = previewUrl
    ? { url: previewUrl, width: preview.width, height: preview.height }
    : still;
  const original: UpstreamImage = { url: fileUrl, width: file.width, height: file.height };
  const mimeType = VIDEO_MIME[file.ext];
  const video: UpstreamVideo | null =
    kind === "video" && mimeType && file.size > 0 ? { url: fileUrl, mimeType, size: file.size } : null;

  if (!thumb || (kind === "video" && !video)) {
    return null;
  }

  return {
    id: makePostId("e621", post.id),
    source: "e621",
    sourceId: String(post.id),
    rating: post.rating === "s" ? "g" : post.rating,
    createdAt: new Date(post.created_at).toISOString(),
    score: post.score.total,
    favCount: post.fav_count,
    width: file.width,
    height: file.height,
    kind,
    tags: tagsOf(post),
    originUrl: originOf(post),
    pageUrl: `${E621_INFO.siteUrl}/posts/${post.id}`,
    duration: kind === "video" ? (post.duration ?? null) : null,
    media: {
      thumb: [thumb],
      display: kind === "video" ? [still ?? thumb] : kind === "gif" ? [original] : [...(still ? [still] : []), original],
      poster: kind === "image" ? [] : [still ?? thumb],
      video,
    },
  };
}

export class E621Adapter implements SourceAdapter {
  readonly info: SourceInfo;
  readonly query = e621Query;
  readonly reads: SourceReads;
  readonly writes: SourceWrites;

  constructor(
    private readonly client: UpstreamClient,
    private readonly authOf: AuthResolver
  ) {
    // e621ng's controllers: a repeat favorite or unfavorite is a 422 with a message; `no_unvote` makes a repeat vote stay a vote.
    this.writes = {
      favorite: (id, on, credential) =>
        attemptWrite(
          "e621",
          () =>
            on
              ? this.client.write("POST", "/favorites.json", { auth: writeAuth(credential), form: { post_id: id } })
              : this.client.write("DELETE", `/favorites/${id}.json`, { auth: writeAuth(credential) }),
          [422]
        ),
      vote: (id, value, credential) =>
        attemptWrite(
          "e621",
          () =>
            value === 0
              ? this.client.write("DELETE", `/posts/${id}/votes.json`, { auth: writeAuth(credential) })
              : this.client.write("POST", `/posts/${id}/votes.json`, {
                  auth: writeAuth(credential),
                  form: { score: value, no_unvote: "true" },
                }),
          value === 0 ? [422] : []
        ),
      comment: (id, body, credential) =>
        attemptWrite("e621", () =>
          this.client.write("POST", "/comments.json", {
            auth: writeAuth(credential),
            form: { "comment[post_id]": id, "comment[body]": body },
          })
        ),
    };
    // e621ng's `pools.json` (`search[name_matches]`, `post_ids` in Pool order) and `notes.json` (`search[post_id]`).
    this.reads = {
      // The daily export, not ~5,000 paged `/tags.json` requests: e621 asks bulk readers to use it.
      catalog: { scan: () => scanE621Export(this.client) },
      relations: { scan: () => this.scanRelations() },
      // `votedup:` and `voteddown:` only answer for the account the request signs in as.
      history: {
        searches: (login) => ({
          favorites: `fav:${login}`,
          upVotes: `votedup:${login}`,
          downVotes: `voteddown:${login}`,
        }),
      },
      pools: idListPools({
        source: "e621",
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
        searchParams: (q) => ({ "search[order]": "updated_at", ...(q ? { "search[name_matches]": `*${q}*` } : {}) }),
        // The search takes 40 tags and a metatag counts as one, so a list of ids is one tag.
        idsPerFetch: 100,
      }),
      notes: {
        listNotes: async (nativeId, context) => {
          if (!/^\d+$/.test(nativeId)) {
            throw notFound("No such post.");
          }

          const raw = await this.request("/notes.json", { "search[post_id]": nativeId, limit: 200 }, context);

          return upstreamNotesOf(raw && typeof raw === "object" && "notes" in raw ? raw.notes : raw);
        },
      },
    };
    this.info = { ...E621_INFO, capabilities: capabilitiesOf(this.writes, true, this.reads) };
  }

  async listComments(nativeId: string, context?: RequestContext) {
    if (!/^\d+$/.test(nativeId)) {
      throw notFound("No such post.");
    }

    return commentsOf(
      await this.request("/comments.json", { group_by: "comment", "search[post_id]": nativeId, limit: 50 }, context)
    );
  }

  async listPosts(params: ListPostsParams): Promise<SourcePage> {
    const cursor = params.cursor ? decodeCursor(params.cursor, cursorSchema) : null;
    const byID = ordersByID(params.query);

    if (cursor && (cursor.kind === "before") !== byID) {
      throw new SourceError("invalid_cursor", "The cursor does not belong to this search.");
    }

    const limit = Math.min(params.limit, MAX_LIMIT);
    // A rating in the text is not doubled: Safe mode is also checked on every fetched post.
    const hasRating = /(^|\s)-?rating:/i.test(params.query);
    const tags = [params.safe && !hasRating ? "rating:s" : "", params.query.trim()]
      .filter(Boolean)
      .join(" ");
    const { posts } = e621PostListSchema.parse(
      await this.request(
        "/posts.json",
        {
          v1: "true",
          tags: tags || undefined,
          limit,
          page: cursor ? (cursor.kind === "before" ? `b${cursor.id}` : cursor.page) : undefined,
        },
        params.context
      )
    );

    return {
      items: posts.flatMap((post) => normalizePost(post) ?? []),
      nextCursor: this.nextCursor(posts, cursor, limit, byID),
    };
  }

  async getPost(sourceId: string, context?: RequestContext): Promise<SourcePost> {
    if (!/^\d+$/.test(sourceId)) {
      throw notFound("No such post.");
    }

    const { post } = e621SinglePostSchema.parse(
      await this.request(`/posts/${sourceId}.json`, { v1: "true" }, context)
    );
    const normalized = normalizePost(post);

    if (!normalized) {
      throw notFound("This post is not available.");
    }

    return { ...normalized, tags: await this.withCounts(normalized.tags, context) };
  }

  async getTag(name: string, context?: RequestContext): Promise<Tag> {
    const [tag] = await this.tagsByName([name], context);

    if (!tag) {
      throw notFound("No such tag.");
    }

    return tag;
  }

  async autocompleteTags(prefix: string, limit: number, context?: RequestContext): Promise<Tag[]> {
    // /tags/autocomplete.json answers 400 under three characters. A wildcard name search on /tags.json takes any
    // prefix, ranked by post count like the autocomplete is. Its wildcard and list characters are not the reader's.
    if (prefix.length < AUTOCOMPLETE_MIN) {
      const bare = prefix.replaceAll(/[*,\s]/g, "");

      // e621 refuses a non-ASCII wildcard search too, and no tag it can answer for starts with one.
      if (!bare || !/^[\x21-\x7e]+$/.test(bare)) {
        return [];
      }

      const short = e621TagListSchema.parse(
        await this.request(
          "/tags.json",
          { "search[name_matches]": `${bare}*`, "search[order]": "count", "search[hide_empty]": "true", limit },
          context
        )
      );

      return short.map((row) => ({ name: row.name, category: row.category, postCount: row.post_count }));
    }

    const rows = e621AutocompleteSchema.parse(
      await this.request("/tags/autocomplete.json", { "search[name_matches]": prefix }, context)
    );

    return rows
      .slice(0, limit)
      .map((row) => ({ name: row.name, category: row.category, postCount: row.post_count }));
  }

  /**
   * Aliases and implications from `tag_aliases.json` and `tag_implications.json`. e621ng's `search[antecedent_name]`
   * takes names split at a space or a comma (`TagRelationship.search`), `search[status]=active` keeps the applied ones.
   */
  async tagKnowledge(
    names: readonly string[],
    context?: RequestContext,
    options?: {
      localCounts?: (names: string[]) => Promise<Record<string, number>>;
      localRelations?: (names: string[]) => Promise<TagRelations & { deferred: boolean }>;
    }
  ): Promise<TagKnowledge> {
    const unique = uniq(names).slice(0, TAG_LOOKUP_CHUNK);

    if (unique.length === 0) {
      return { aliases: {}, implications: {}, counts: {} };
    }

    const relations = async (path: string, antecedents: string[], limit: number) =>
      e621RelationListSchema.parse(
        await this.request(
          path,
          { "search[antecedent_name]": antecedents.join(","), "search[status]": "active", limit },
          context
        )
      );
    const local = await options?.localRelations?.(unique);
    const aliases = local
      ? { ...local.aliases }
      : Object.fromEntries(
          (await relations("/tag_aliases.json", unique, RELATION_LIMIT)).map((row) => [
            row.antecedent_name,
            row.consequent_name,
          ])
        );
    const canonical = uniq(unique.map((name) => aliases[name] ?? name));
    const counts: Record<string, number> = { ...(await options?.localCounts?.(canonical)) };
    const missing = canonical.filter((name) => counts[name] === undefined);

    for (const tag of missing.length > 0 ? await this.tagsByName(missing, context) : []) {
      counts[tag.name] = tag.postCount ?? 0;
    }

    if (local) {
      return {
        aliases,
        implications: Object.fromEntries(
          Object.entries(local.implications).map(([name, implied]) => [name, [...implied]])
        ),
        counts,
        ...(local.deferred ? { deferred: true } : {}),
      };
    }

    return {
      aliases,
      implications: await implicationClosure(canonical, (frontier) =>
        relations("/tag_implications.json", frontier, RELATION_LIMIT)
      ),
      counts,
    };
  }

  /**
   * Every active alias, then every active implication, newest id first. `page=b<id>` is e621ng's id bound: unlike
   * the page number it has no depth cap. `only` is ignored by these endpoints, so each row arrives whole.
   */
  private async *scanRelations(): AsyncGenerator<CatalogRelation[]> {
    for (const [kind, path] of [
      ["alias", "/tag_aliases.json"],
      ["implication", "/tag_implications.json"],
    ] as const) {
      let before: number | null = null;

      for (;;) {
        // oxlint-disable-next-line no-await-in-loop
        const raw = await this.request(
          path,
          {
            "search[status]": "active",
            limit: RELATION_SWEEP_PAGE,
            ...(before === null ? {} : { page: `b${before}` }),
          },
          undefined
        );
        const rows = Array.isArray(raw) ? raw : null;

        if (!rows) {
          throw new SourceError("upstream_unavailable", `e621 sent no ${kind} list.`);
        }

        // One odd row must not stop the whole refresh, so rows are read one by one.
        const parsed = rows.flatMap((row) => {
          const result = e621RelationRowSchema.safeParse(row);

          return result.success && result.data.status === "active" ? [result.data] : [];
        });
        const ids = parsed.map((row) => row.id);

        yield parsed.map((row) => ({
          kind,
          antecedent: row.antecedent_name,
          consequent: row.consequent_name,
          createdAt: new Date(row.created_at),
        }));

        if (rows.length < RELATION_SWEEP_PAGE || ids.length === 0) {
          break;
        }

        before = Math.min(...ids);
      }
    }
  }

  private nextCursor(
    posts: E621Post[],
    cursor: E621Cursor | null,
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

    return page > 750 ? null : encodeCursor({ kind: "page", page });
  }

  private async withCounts(tags: Tag[], context: RequestContext | undefined): Promise<Tag[]> {
    const counts = new Map(
      (await this.tagsByName(tags.map((tag) => tag.name), context)).map((tag) => [tag.name, tag.postCount])
    );

    return tags.map((tag) => ({ ...tag, postCount: counts.get(tag.name) ?? null }));
  }

  private async tagsByName(names: string[], context: RequestContext | undefined): Promise<Tag[]> {
    const found = await Promise.all(
      chunk(names, TAG_LOOKUP_CHUNK).map(async (group) =>
        e621TagListSchema.parse(
          await this.request(
            "/tags.json",
            { "search[name]": group.join(","), limit: group.length },
            context
          )
        )
      )
    );

    return found
      .flat()
      .map((tag) => ({ name: tag.name, category: tag.category, postCount: tag.post_count }));
  }

  /** Signs the request, then gives the statuses the shared client leaves to us e621's meaning. */
  private async request(
    path: string,
    params: Record<string, string | number | undefined>,
    context: RequestContext | undefined
  ): Promise<unknown> {
    const auth = this.authOf(context);

    try {
      return await this.client.getJson(path, params, { auth });
    } catch (error) {
      if (!(error instanceof UpstreamStatusError)) {
        throw error;
      }

      const reason = e621ErrorSchema.safeParse(safeJson(error.body));
      const said = reason.success ? (reason.data.reason ?? reason.data.message ?? "") : "";

      if (error.status === 404) {
        throw notFound("e621 has no such resource.", error);
      }

      if (error.status === 422) {
        throw new SourceError("tag_limit_exceeded", "e621 found the search too complex or with too many tags.", {
          cause: error,
        });
      }

      if (error.status === 410) {
        throw new SourceError("invalid_cursor", "e621 does not page that deep.", { cause: error });
      }

      if (error.status === 401 || (error.status === 403 && auth.headers)) {
        throw new SourceError("forbidden", "e621 refused the API key.", { cause: error });
      }

      // A 403 without a key is e621 refusing the User-Agent, which is ours to fix, not the user's.
      throw new SourceError("upstream_unavailable", `e621 refused the request (${error.status}${said ? `, ${said}` : ""}).`, {
        cause: error,
      });
    }
  }
}

export function createE621Adapter(client: UpstreamClient, server: SourceCredential | null) {
  return new E621Adapter(client, authResolver("e621", E621_INFO.auth, "e621", server));
}
