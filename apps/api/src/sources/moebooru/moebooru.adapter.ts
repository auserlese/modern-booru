import { moebooruQuery } from "@unibooru/query";
import type { QueryCapabilities } from "@unibooru/query";
import {
  makePostId,
  type MediaKind,
  type SourceInfo,
  type Tag,
  type TagCategory,
} from "@unibooru/schemas";
import { z } from "zod";

import type {
  CatalogTag,
  ListPostsParams,
  SourceAdapter,
  SourcePool,
  SourceReads,
  SourceWrites,
  SourcePage,
  SourcePost,
  TagKnowledge,
  UpstreamImage,
  UpstreamVideo,
} from "../adapter";
import { capabilitiesOf } from "../adapter";
import { type AuthResolver, type RequestContext, writeAuth } from "../credentials";
import { commentsOf } from "../shared/comments";
import { upstreamNotesOf } from "../notes";
import { plainDescription } from "../shared/pools";
import { attemptWrite } from "../shared/helpers";
import { decodeCursor, encodeCursor } from "../cursor";
import { makePoolId } from "@unibooru/schemas";
import { SourceError } from "../errors";
import {
  TagMemo,
  VIDEO_MIME,
  extensionOf,
  fitWithin,
  isoOf,
  loosely,
  kindOfExtension,
  notFound,
} from "../shared/helpers";
import { type UpstreamClient, UpstreamStatusError } from "../upstream-client";
import {
  type MoebooruPool,
  type MoebooruPost,
  moebooruCategory,
  moebooruPoolListSchema,
  moebooruPoolShowSchema,
  moebooruPostSchema,
  moebooruPostListSchema,
  moebooruSummarySchema,
  moebooruTagListSchema,
  moebooruTagSchema,
} from "./moebooru.schemas";
import { inMilliseconds, TIME_UNIT } from "../../platform/duration";

/** What distinguishes one Moebooru site from another. */
export type MoebooruSite = {
  info: SourceInfo;
  /** The site's origin as configured, for page links. */
  origin: string;
};

const MAX_LIMIT = 100;
const cursorSchema = z.object({ page: z.number().int().min(2).max(100_000) });
const poolCursorSchema = z.object({ page: z.number().int().min(2).max(100_000), offset: z.number().int().positive() });

/** The tag summary lists every tag the site has; it is read once and trusted this long. */
const SUMMARY_TTL_MS = inMilliseconds(6, TIME_UNIT.HOUR);
const SUMMARY_RETRY_MS = inMilliseconds(10, TIME_UNIT.MINUTE);
const SUMMARY_TIMEOUT_MS = inMilliseconds(1, TIME_UNIT.MINUTE);
/** `tag.json?limit=0` is the whole tag table in one answer (about 7 MB on yande.re). */
const CATALOG_TIMEOUT_MS = inMilliseconds(3, TIME_UNIT.MINUTE);

function originOf(post: MoebooruPost): string | null {
  return post.source && /^https?:\/\//.test(post.source) ? post.source : null;
}

/** Moebooru's `post/vote` takes 0 to 3, and 3 is the site's favorite. A repeat answers 423 "Already voted". */
const FAVORITE_SCORE = 3;

export class MoebooruAdapter implements SourceAdapter {
  readonly info: SourceInfo;
  readonly writes: SourceWrites;
  readonly reads: SourceReads;
  readonly query: QueryCapabilities = moebooruQuery;
  private readonly memo = new TagMemo();
  /** Categories other than general, from the summary. A name absent here is general. */
  private categories = new Map<string, TagCategory>();
  private summary: { loadedAt: number; failedAt: number | null } | null = null;
  private loading: Promise<void> | null = null;

  constructor(
    private readonly site: MoebooruSite,
    private readonly client: UpstreamClient,
    private readonly authOf: AuthResolver,
    private readonly now: () => number = Date.now
  ) {
    const name = site.info.name;

    // `vote` is left out on purpose: Moebooru keeps one score per user and post, and favorites are score 3 of it,
    // so an up-vote from here would overwrite a favorite. Reported as unsupported, with that reason, until Votes get their own place.
    this.writes = {
      favorite: (id, on, credential) =>
        attemptWrite(
          name,
          () =>
            this.client.write("POST", "/post/vote.json", {
              auth: writeAuth(credential),
              form: { id, score: on ? FAVORITE_SCORE : 0 },
            }),
          [423]
        ),
      comment: (id, body, credential) =>
        attemptWrite(name, () =>
          this.client.write("POST", "/comment/create.json", {
            auth: writeAuth(credential),
            form: { "comment[post_id]": id, "comment[body]": body },
          })
        ),
    };
    // Documented at /help/api: `pool.xml` (query, page), `pool/show.xml` (id, page) and `note.xml` (post_id), all served as .json too.
    this.reads = {
      catalog: { scan: () => this.scanCatalog() },
      // A favorite is score 3 of the one vote Moebooru keeps per user and Post, so only favorites can be told apart.
      history: { searches: (login) => ({ favorites: `vote:3:${login}` }) },
      pools: {
        listPools: async ({ q, cursor, context }) => {
          const page = cursor ? decodeCursor(cursor, cursorSchema).page : 1;
          const rows = moebooruPoolListSchema.parse(
            await this.request("/pool.json", { query: q.trim() || undefined, page }, context)
          );

          // The site picks the page size and has no limit parameter; an empty page is the end.
          return {
            items: rows.map((row) => this.toPool(row, null)),
            nextCursor: rows.length > 0 && page < 100_000 ? encodeCursor({ page: page + 1 }) : null,
          };
        },
        getPool: async (nativeId, context) => {
          const { posts: _posts, ...row } = await this.showPool(nativeId, 1, context);

          // A list row has no cover on this family: it costs one request per Pool, so only the reader asks.
          return this.toPool(row, null);
        },
        listPoolPosts: async (nativeId, { cursor, context }) => {
          const at = cursor ? decodeCursor(cursor, poolCursorSchema) : { page: 1, offset: 0 };
          const show = await this.showPool(nativeId, at.page, context);
          const posts = show.posts.flatMap((raw) => {
            const parsed = moebooruPostSchema.safeParse(raw);

            return parsed.success ? [parsed.data] : [];
          });
          const end = at.offset + show.posts.length;

          return {
            items: posts.flatMap((post) => this.normalize(post) ?? []),
            nextCursor:
              show.posts.length > 0 && end < (show.post_count ?? 0)
                ? encodeCursor({ page: at.page + 1, offset: end })
                : null,
            offset: at.offset,
          };
        },
      },
      notes: {
        listNotes: async (nativeId, context) => {
          if (!/^\d+$/.test(nativeId)) {
            throw notFound("No such post.");
          }

          return upstreamNotesOf(await this.request("/note.json", { post_id: nativeId }, context));
        },
      },
    };
    this.info = { ...site.info, capabilities: capabilitiesOf(this.writes, true, this.reads) };
  }

  /** `limit=0` means no limit on Moebooru, so the whole catalog is one request and one page. */
  private async *scanCatalog(): AsyncGenerator<CatalogTag[]> {
    const rows = await this.request("/tag.json", { limit: 0 }, undefined, CATALOG_TIMEOUT_MS);

    if (!Array.isArray(rows)) {
      throw new SourceError("upstream_unavailable", `${this.info.name} sent no tag list.`);
    }

    // One odd row must not stop the whole refresh, so rows are read one by one.
    yield rows.flatMap((row): CatalogTag[] => {
      const parsed = moebooruTagSchema.safeParse(row);

      return parsed.success
        ? [
            {
              name: parsed.data.name,
              category: moebooruCategory(parsed.data.type),
              postCount: parsed.data.count,
              sourceCategory: String(parsed.data.type),
            },
          ]
        : [];
    });
  }

  private showPool(nativeId: string, page: number, context: RequestContext | undefined) {
    if (!/^\d+$/.test(nativeId)) {
      throw notFound("No such pool.");
    }

    return this.request("/pool/show.json", { id: nativeId, page }, context).then((raw) => {
      // A Pool the site no longer shows (deleted, or not public) answers with a JSON array instead of the object.
      if (Array.isArray(raw)) {
        throw notFound("No such pool.");
      }

      return moebooruPoolShowSchema.parse(raw);
    });
  }

  private toPool(row: MoebooruPool, cover: SourcePost | null): SourcePool {
    const date = row.updated_at === null || row.updated_at === undefined ? null : loosely(row.updated_at);

    return {
      id: makePoolId(this.info.id, row.id),
      source: this.info.id,
      sourceId: String(row.id),
      name: row.name.replaceAll("_", " "),
      description: plainDescription(row.description),
      postCount: row.post_count ?? 0,
      creator: null,
      updatedAt: date,
      category: null,
      cover,
    };
  }

  async listComments(nativeId: string, context?: RequestContext) {
    if (!/^\d+$/.test(nativeId)) {
      throw notFound("No such post.");
    }

    return commentsOf(await this.request("/comment.json", { post_id: nativeId }, context));
  }

  async listPosts(params: ListPostsParams): Promise<SourcePage> {
    const cursor = params.cursor ? decodeCursor(params.cursor, cursorSchema) : null;
    const limit = Math.min(params.limit, MAX_LIMIT);
    // A rating in the text is not doubled: two rating metatags in one search "will not work".
    const hasRating = /(^|\s)-?rating:/i.test(params.query);
    const tags = [params.safe && !hasRating ? "rating:safe" : "", params.query.trim()]
      .filter(Boolean)
      .join(" ");
    const posts = moebooruPostListSchema.parse(
      await this.request(
        "/post.json",
        { tags: tags || undefined, limit, page: cursor?.page },
        params.context
      )
    );

    return {
      items: posts.flatMap((post) => this.normalize(post) ?? []),
      // A short page is the end. The cursor comes from the raw page, so skipped posts cannot stall paging.
      nextCursor:
        posts.length >= limit ? encodeCursor({ page: (cursor?.page ?? 1) + 1 }) : null,
    };
  }

  async getPost(sourceId: string, context?: RequestContext): Promise<SourcePost> {
    if (!/^\d+$/.test(sourceId)) {
      throw notFound("No such post.");
    }

    const [post] = moebooruPostListSchema.parse(
      await this.request("/post.json", { tags: `id:${sourceId}`, limit: 1 }, context)
    );
    const normalized = post ? this.normalize(post) : null;

    if (!normalized || normalized.sourceId !== sourceId) {
      throw notFound("No such post.");
    }

    await this.loadSummary(context);

    return { ...normalized, tags: normalized.tags.map((tag) => this.memo.dress(tag.name)).map((tag) => this.withCategory(tag)) };
  }

  async getTag(name: string, context?: RequestContext): Promise<Tag> {
    // `name` is a LIKE match, so ask for the most used first: the exact name is among them unless it is rare and a part of many.
    const rows = await this.tagRows({ name, order: "count", limit: MAX_LIMIT }, context);
    const tag = rows.find((row) => row.name === name);

    if (!tag) {
      throw notFound("No such tag.");
    }

    return tag;
  }

  async autocompleteTags(prefix: string, limit: number, context?: RequestContext): Promise<Tag[]> {
    return (
      await this.tagRows({ name: `${prefix.replaceAll("*", "")}*`, order: "count", limit }, context)
    ).slice(0, limit);
  }

  tagKnowledge(names: readonly string[]): Promise<TagKnowledge> {
    // No bulk lookup exists and `name` takes one tag, so only what earlier lookups taught us is known. Costs no request.
    const counts: Record<string, number> = {};

    for (const name of names) {
      const { postCount } = this.memo.dress(name);

      if (postCount !== null) {
        counts[name] = postCount;
      }
    }

    return Promise.resolve({ aliases: {}, implications: {}, counts });
  }

  private withCategory(tag: Tag): Tag {
    return this.memo.has(tag.name) ? tag : { ...tag, category: this.categories.get(tag.name) ?? tag.category };
  }

  private normalize(post: MoebooruPost): SourcePost | null {
    const { origin } = this.site;

    if (!post.file_url || !post.preview_url || post.status === "deleted") {
      return null;
    }

    const extension = (post.file_ext ?? extensionOf(post.file_url)).toLowerCase();
    const kind: MediaKind = kindOfExtension(extension);
    const original: UpstreamImage = { url: post.file_url, width: post.width, height: post.height };
    const thumb: UpstreamImage = {
      url: post.preview_url,
      ...(post.actual_preview_width && post.actual_preview_height
        ? { width: post.actual_preview_width, height: post.actual_preview_height }
        : fitWithin(post, 150)),
    };
    const sample: UpstreamImage | null =
      post.sample_url && post.sample_url !== post.file_url && post.sample_width && post.sample_height
        ? { url: post.sample_url, width: post.sample_width, height: post.sample_height }
        : null;
    const mimeType = VIDEO_MIME[extension];
    const video: UpstreamVideo | null =
      kind === "video" && mimeType && post.file_size
        ? { url: post.file_url, mimeType, size: post.file_size }
        : null;

    if (kind === "video" && !video) {
      return null;
    }

    return {
      id: makePostId(this.info.id, post.id),
      source: this.info.id,
      sourceId: String(post.id),
      rating: post.rating === "s" ? "g" : post.rating,
      createdAt: isoOf(post.created_at) ?? new Date(0).toISOString(),
      score: post.score,
      // A post carries no favorites count.
      favCount: null,
      width: post.width,
      height: post.height,
      kind,
      tags: post.tags
        .split(/\s+/)
        .filter(Boolean)
        .map((name) => this.withCategory(this.memo.dress(name))),
      originUrl: originOf(post),
      pageUrl: `${origin}/post/show/${post.id}`,
      // A video post has no duration in the API.
      duration: null,
      media: {
        thumb: [thumb],
        display: kind === "video" ? [thumb] : kind === "gif" ? [original] : [...(sample ? [sample] : []), original],
        poster: kind === "image" ? [] : [thumb],
        video,
      },
    };
  }

  /** Reads the site's whole tag list once for the types of the tags a post carries; failures leave every tag general. */
  private async loadSummary(context: RequestContext | undefined): Promise<void> {
    const now = this.now();

    if (
      this.summary &&
      (this.summary.failedAt === null
        ? now - this.summary.loadedAt < SUMMARY_TTL_MS
        : now - this.summary.failedAt < SUMMARY_RETRY_MS)
    ) {
      return;
    }

    this.loading ??= this.fetchSummary(context, now).finally(() => {
      this.loading = null;
    });

    await this.loading;
  }

  private async fetchSummary(context: RequestContext | undefined, now: number): Promise<void> {
    try {
      const { data } = moebooruSummarySchema.parse(
        await this.client.getJson("/tag/summary.json", {}, { auth: this.authOf(context), timeoutMs: SUMMARY_TIMEOUT_MS })
      );
      const categories = new Map<string, TagCategory>();

      for (const entry of data.split(" ")) {
        const [code, name] = entry.split("`");
        const category = moebooruCategory(Number(code));

        if (name && category !== "general") {
          categories.set(name, category);
        }
      }

      this.categories = categories;
      this.summary = { loadedAt: now, failedAt: null };
    } catch (error) {
      // A missing summary costs categories, never the post. A key problem is still the user's to see.
      if (error instanceof SourceError && error.code === "credentials_required") {
        throw error;
      }

      this.summary = { loadedAt: now, failedAt: now };
    }
  }

  private async tagRows(
    params: Record<string, string | number>,
    context: RequestContext | undefined
  ): Promise<Tag[]> {
    const rows = moebooruTagListSchema.parse(await this.request("/tag.json", params, context));
    const tags = rows.map((row) => ({
      name: row.name,
      category: moebooruCategory(row.type),
      postCount: row.count,
    }));

    this.memo.remember(tags);

    return tags;
  }

  /** Signs the request, then gives the statuses the shared client leaves to us Moebooru's meaning. */
  private async request(
    path: string,
    params: Record<string, string | number | undefined>,
    context: RequestContext | undefined,
    timeoutMs?: number
  ): Promise<unknown> {
    const auth = this.authOf(context);

    try {
      return await this.client.getJson(path, params, { auth, ...(timeoutMs ? { timeoutMs } : {}) });
    } catch (error) {
      if (!(error instanceof UpstreamStatusError)) {
        throw error;
      }

      const name = this.info.name;

      if (error.status === 404) {
        throw notFound(`${name} has no such resource.`, error);
      }

      // Only a refused login is the reader's key to fix (and the only 403 `forbidden` ever says). The site shutting out an
      // anonymous read (Cloudflare in front of Konachan) is the Source being unreachable for us: `upstream_unavailable`.
      if (error.status === 403 && auth.params) {
        throw new SourceError("forbidden", `${name} denied access; check the login.`, {
          cause: error,
        });
      }

      throw new SourceError("upstream_unavailable", `${name} refused the request (${error.status}).`, {
        cause: error,
      });
    }
  }
}
