import { chunk, uniq } from "es-toolkit";
import {
  makePostId,
  type MediaKind,
  type SourceInfo,
  type Tag,
} from "@unibooru/schemas";
import type { QueryCapabilities } from "@unibooru/query";
import { z } from "zod";

import type {
  CatalogResume,
  CatalogTag,
  ListPostsParams,
  SourceAdapter,
  SourceReads,
  SourceWrites,
  SweepPacing,
  SourcePage,
  SourcePost,
  TagKnowledge,
  UpstreamImage,
  UpstreamVideo,
} from "../adapter";
import { capabilitiesOf } from "../adapter";
import type { AuthResolver, RequestAuth, RequestContext } from "../credentials";
import { commentsOf } from "../shared/comments";
import { decodeCursor, encodeCursor } from "../cursor";
import { SourceError } from "../errors";
import {
  TagMemo,
  VIDEO_MIME,
  decodeEntities,
  extensionOf,
  fitWithin,
  isoOf,
  kindOfExtension,
  notFound,
  parseGelbooruDate,
  ratingOf,
} from "../shared/helpers";
import { type UpstreamClient, UpstreamStatusError } from "../upstream-client";
import {
  type DapiPost,
  type DapiTag,
  dapiCategory,
  dapiPostPageSchema,
  dapiTagPageSchema,
  parseCommentXml,
  parseTagXml,
} from "./dapi.schemas";

/** What distinguishes one site of the family: who it is, what its search accepts, where its files live. */
export type DapiSite = {
  info: SourceInfo;
  query: QueryCapabilities;
  /** The site's origin, for page links and for files an answer names only by directory and image. */
  origin: string;
  /** Words that, with no rating of their own in the Query, keep a search to safe ratings. */
  safeTerms: string;
  /** How tags are read: the DAPI answers JSON, Gelbooru 0.2 only XML, and only one name at a time (`name`, not `names`). */
  tags: "json" | "xml";
  /** Most posts the site lets one request page through (`limit` times `pid`). Null when it says nothing. */
  depthLimit: number | null;
  /** Largest `limit` one request takes. */
  maxLimit: number;
  /**
   * Present when the site's tags are swept into the Tag catalog. `pageSize` is the most tag rows one request
   * returns (Gelbooru caps it at 100 whatever `limit` asks; Safebooru's XML answers 1000).
   */
  catalog?: { pageSize: number; pacing?: SweepPacing };
};

const cursorSchema = z.object({ pid: z.number().int().min(1).max(100_000) });

const TAG_LOOKUP_CHUNK = 100;
const TAG_LOOKUP_MAX = 200;
/** Requests a post's tags may cost on a site that looks tags up one name at a time. */
const SINGLE_LOOKUP_BUDGET = 4;

/** The part of the file name the derived sample and thumbnail names reuse: Gelbooru 0.2 names them after the image, not the hash. */
function stemOf(post: DapiPost): string | undefined {
  const stem = post.image?.replace(/\.[a-z0-9]+$/i, "");

  if (stem) {
    return stem;
  }

  return post.md5 ?? post.hash;
}

function thumbOf(post: DapiPost, origin: string): UpstreamImage[] {
  const stem = stemOf(post);
  const url =
    post.preview_url ??
    (post.directory && stem ? `${origin}/thumbnails/${post.directory}/thumbnail_${stem}.jpg` : undefined);

  if (!url) {
    return [];
  }

  const size =
    post.preview_width && post.preview_height
      ? { width: post.preview_width, height: post.preview_height }
      : fitWithin(post, 250);

  return [{ url, ...size }];
}

/** A size of 0 means the site has no such file; the original's size stands in. */
const positiveOr = (size: number | undefined, fallback: number) => (size && size > 0 ? size : fallback);

function sampleOf(post: DapiPost, origin: string): UpstreamImage | null {
  const has = post.sample === true || post.sample === 1 || post.sample === "1" || post.sample === "true";
  const stem = stemOf(post);
  const url =
    post.sample_url ??
    (has && post.directory && stem ? `${origin}/samples/${post.directory}/sample_${stem}.jpg` : undefined);

  if (!url || (post.sample !== undefined && !has)) {
    return null;
  }

  return {
    url,
    width: positiveOr(post.sample_width, post.width),
    height: positiveOr(post.sample_height, post.height),
  };
}

function originOf(post: DapiPost): string | null {
  return post.source && /^https?:\/\//.test(post.source) ? post.source : null;
}

/** Gelbooru and 0.2 sites have no write endpoint in DAPI (documented): favorites, votes and comments exist only on the site. */
export class DapiAdapter implements SourceAdapter {
  readonly info: SourceInfo;
  readonly writes: SourceWrites = {};
  /** DAPI documents posts, tags, users and comments only: no pools, notes or image search. */
  readonly reads: SourceReads;
  readonly query: QueryCapabilities;
  private readonly memo = new TagMemo();
  private readonly videoSizes = new Map<string, number>();

  constructor(
    private readonly site: DapiSite,
    private readonly client: UpstreamClient,
    private readonly authOf: AuthResolver
  ) {
    this.reads = site.catalog
      ? {
          catalog: {
            ...(site.catalog.pacing ? { pacing: site.catalog.pacing } : {}),
            scan: (_since, resume) => this.scanCatalog(site.catalog?.pageSize ?? 100, resume),
          },
        }
      : {};
    this.info = { ...site.info, capabilities: capabilitiesOf(this.writes, true) };
    this.query = site.query;
  }

  async listComments(nativeId: string, context?: RequestContext) {
    if (!/^\d+$/.test(nativeId)) {
      throw new SourceError("not_found", "No such post.");
    }

    const params = { page: "dapi", s: "comment", q: "index", post_id: nativeId };

    if (this.site.tags === "xml") {
      return commentsOf(parseCommentXml(await this.requestText("/index.php", params, context)), { escaped: true });
    }

    const raw = await this.request("/index.php", { ...params, json: 1 }, context);
    const rows = z.object({ comment: z.union([z.array(z.unknown()), z.object({}).loose()]) }).safeParse(raw);

    return commentsOf(
      rows.success ? (Array.isArray(rows.data.comment) ? rows.data.comment : [rows.data.comment]) : [],
      { escaped: true }
    );
  }

  async listPosts(params: ListPostsParams): Promise<SourcePage> {
    const cursor = params.cursor ? decodeCursor(params.cursor, cursorSchema) : null;
    const pid = cursor?.pid ?? 0;
    const limit = Math.min(params.limit, this.site.maxLimit);
    // A rating in the text is not doubled: two rating metatags in one search do not work on these sites.
    const hasRating = /(^|\s)-?rating:/i.test(params.query);
    const tags = [params.safe && !hasRating ? this.site.safeTerms : "", params.query.trim()]
      .filter(Boolean)
      .join(" ");
    const page = await this.pageOf(
      { tags: tags || undefined, limit, pid },
      params.context
    );
    const items = (await Promise.all(page.posts.map((post) => this.normalize(post)))).flatMap(
      (post) => post ?? []
    );

    return { items, nextCursor: this.nextCursor(page, pid, limit) };
  }

  async getPost(
    sourceId: string,
    context?: RequestContext,
    options?: { localCounts?: (names: string[]) => Promise<Record<string, number>> }
  ): Promise<SourcePost> {
    if (!/^\d+$/.test(sourceId)) {
      throw notFound("No such post.");
    }

    const [post] = (
      await this.pageOf({ tags: undefined, id: sourceId, limit: 1, pid: 0 }, context)
    ).posts;
    const normalized = post ? await this.normalize(post) : null;

    if (!normalized || normalized.sourceId !== sourceId) {
      throw notFound("No such post.");
    }

    return { ...normalized, tags: await this.withCategories(normalized.tags, context, options?.localCounts) };
  }

  async getTag(name: string, context?: RequestContext): Promise<Tag> {
    const [tag] = await this.tagsByName([name], context);

    if (!tag) {
      throw notFound("No such tag.");
    }

    return tag;
  }

  async autocompleteTags(prefix: string, limit: number, context?: RequestContext): Promise<Tag[]> {
    const tags = await this.tagRows(
      {
        name_pattern: `${prefix.replaceAll("%", "")}%`,
        orderby: "count",
        order: "DESC",
        limit: Math.min(100, limit * 2),
      },
      context
    );

    return tags
      .filter((tag) => tag.name.startsWith(prefix))
      .slice(0, limit);
  }

  async tagKnowledge(
    names: readonly string[],
    context?: RequestContext,
    options?: { localCounts?: (names: string[]) => Promise<Record<string, number>> }
  ): Promise<TagKnowledge> {
    // The site documents no alias or implication lookup: posts carry the tags they carry, and counts are all we learn.
    const unique = uniq(names).slice(0, TAG_LOOKUP_CHUNK);
    const counts: Record<string, number> = { ...(await options?.localCounts?.(unique)) };
    const tags = await this.tagsByName(
      unique.filter((name) => counts[name] === undefined),
      context
    );

    for (const tag of tags) {
      counts[tag.name] = tag.postCount ?? 0;
    }

    return { aliases: {}, implications: {}, counts };
  }

  private nextCursor(
    page: { posts: DapiPost[]; count: number | null },
    pid: number,
    limit: number
  ): string | null {
    const next = pid + 1;
    const more =
      page.count === null ? page.posts.length >= limit : next * limit < page.count && page.posts.length > 0;
    const tooDeep = this.site.depthLimit !== null && (next + 1) * limit > this.site.depthLimit;

    return more && !tooDeep ? encodeCursor({ pid: next }) : null;
  }

  private async pageOf(
    params: { tags: string | undefined; id?: string; limit: number; pid: number },
    context: RequestContext | undefined
  ) {
    const raw = await this.request(
      "/index.php",
      { page: "dapi", s: "post", q: "index", json: 1, ...params },
      context
    );

    return dapiPostPageSchema.parse(raw);
  }

  private async normalize(post: DapiPost): Promise<SourcePost | null> {
    const { origin } = this.site;
    const fileUrl =
      post.file_url ??
      (post.directory && post.image ? `${origin}/images/${post.directory}/${post.image}` : undefined);

    if (!fileUrl || post.status === "deleted") {
      return null;
    }

    const extension = extensionOf(fileUrl) || extensionOf(post.image ?? "");
    const kind: MediaKind = kindOfExtension(extension);
    const thumb = thumbOf(post, origin);
    const sample = sampleOf(post, origin);
    const original: UpstreamImage = { url: fileUrl, width: post.width, height: post.height };
    const still = sample ?? thumb.at(-1);

    if (thumb.length === 0 || !still) {
      return null;
    }

    const video = kind === "video" ? await this.videoOf(fileUrl, extension) : null;

    if (kind === "video" && !video) {
      return null;
    }

    const display =
      kind === "video" ? [still] : kind === "gif" ? [original] : [...(sample ? [sample] : []), original];
    const createdAt =
      (post.created_at ? parseGelbooruDate(post.created_at) : null) ?? isoOf(post.change) ?? new Date(0).toISOString();

    return {
      id: makePostId(this.info.id, post.id),
      source: this.info.id,
      sourceId: String(post.id),
      rating: ratingOf(post.rating),
      createdAt,
      score: post.score ?? 0,
      favCount: null,
      width: post.width,
      height: post.height,
      kind,
      tags: post.tags
        .split(/\s+/)
        .filter(Boolean)
        .map((name) => this.memo.dress(decodeEntities(name))),
      originUrl: originOf(post),
      pageUrl: `${origin}/index.php?page=post&s=view&id=${post.id}`,
      duration: null,
      media: { thumb, display, poster: kind === "image" ? [] : [still], video },
    };
  }

  /** The API reports no file size for a video, and range requests need one, so the CDN is asked once per file. */
  private async videoOf(url: string, extension: string): Promise<UpstreamVideo | null> {
    const mimeType = VIDEO_MIME[extension];

    if (!mimeType) {
      return null;
    }

    const known = this.videoSizes.get(url);
    const size = known ?? (await this.client.contentLength(url));

    if (!size) {
      return null;
    }

    this.videoSizes.set(url, size);

    return { url, mimeType, size };
  }

  private async withCategories(
    tags: Tag[],
    context: RequestContext | undefined,
    localCounts?: (names: string[]) => Promise<Record<string, number>>
  ): Promise<Tag[]> {
    const unknown = tags.filter((tag) => tag.postCount === null).map((tag) => tag.name);
    // What the Tag catalog holds is dressed on in by the service, so only the names it misses cost a request.
    const held = unknown.length > 0 ? ((await localCounts?.(unknown)) ?? {}) : {};
    const names = unknown
      .filter((name) => held[name] === undefined)
      // With one request per name, the tags most likely to be artists, characters and series come first: they carry a qualifier.
      .toSorted((a, b) => Number(b.includes("_(")) - Number(a.includes("_(")))
      .slice(0, this.site.tags === "xml" ? SINGLE_LOOKUP_BUDGET : TAG_LOOKUP_MAX);
    const known = new Map((await this.tagsByName(names, context)).map((tag) => [tag.name, tag]));

    return tags.map((tag) => known.get(tag.name) ?? tag);
  }

  private async tagsByName(names: string[], context: RequestContext | undefined): Promise<Tag[]> {
    if (names.length === 0) {
      return [];
    }

    const found = await Promise.all(
      this.site.tags === "xml"
        ? names.map((name) => this.tagRows({ name, limit: 1 }, context))
        : chunk(names, TAG_LOOKUP_CHUNK).map((group) =>
            this.tagRows({ names: group.join(" "), limit: group.length }, context)
          )
    );

    // A site that ignores the filter answers its first tags; only the names asked for are kept.
    const wanted = new Set(names);

    return found.flat().filter((tag) => wanted.has(tag.name));
  }

  private async tagPage(
    params: Record<string, string | number>,
    context: RequestContext | undefined
  ): Promise<DapiTag[]> {
    const base = { page: "dapi", s: "tag", q: "index", ...params };

    return this.site.tags === "xml"
      ? parseTagXml(await this.requestText("/index.php", base, context))
      : dapiTagPageSchema.parse(await this.request("/index.php", { ...base, json: 1 }, context));
  }

  /**
   * Every tag the site has, for the Catalog refresh, signed with the server key only (a reader's own key never fills
   * a catalog everyone reads). Paged by `after_id` over ascending ids: `pid` would also reach the end, but a page
   * boundary shifts when a tag is added mid-sweep, and an id bound does not. An empty page is the end. The last id
   * seen is the resume cursor.
   */
  private async *scanCatalog(pageSize: number, resume: CatalogResume | undefined): AsyncGenerator<CatalogTag[]> {
    let after = Number(resume?.cursor ?? 0);

    if (!Number.isSafeInteger(after) || after < 0) {
      throw new SourceError("unsupported_query", `${this.info.name} cannot resume a sweep from ${resume?.cursor}.`);
    }

    for (;;) {
      // oxlint-disable-next-line no-await-in-loop
      const rows = await this.tagPage(
        { orderby: "id", order: "ASC", after_id: after, limit: pageSize },
        undefined
      );

      if (rows.length === 0) {
        return;
      }

      const last = Math.max(...rows.map((row) => row.id ?? 0));

      // A site that ignores `after_id` would answer the same page forever.
      if (last <= after) {
        throw new SourceError("upstream_unavailable", `${this.info.name} did not advance its tag list.`);
      }

      after = last;
      resume?.report(String(after));

      yield rows.map((row) => ({
        name: decodeEntities(row.name),
        category: dapiCategory(row.type),
        postCount: row.count,
        sourceCategory: String(row.type),
      }));
    }
  }

  private async tagRows(
    params: Record<string, string | number>,
    context: RequestContext | undefined
  ): Promise<Tag[]> {
    const rows = await this.tagPage(params, context);
    const tags = rows.map((row) => ({
      name: decodeEntities(row.name),
      category: dapiCategory(row.type),
      postCount: row.count,
    }));

    this.memo.remember(tags);

    return tags;
  }

  private requestText(
    path: string,
    params: Record<string, string | number | undefined>,
    context: RequestContext | undefined
  ): Promise<string> {
    return this.guarded(context, (auth) => this.client.getText(path, params, { auth }));
  }

  /** Signs the request, then gives the statuses the shared client leaves to us this Source's meaning. */
  private async request(
    path: string,
    params: Record<string, string | number | undefined>,
    context: RequestContext | undefined
  ): Promise<unknown> {
    return this.guarded(context, (auth) => this.client.getJson(path, params, { auth }));
  }

  private async guarded<T>(
    context: RequestContext | undefined,
    send: (auth: RequestAuth) => Promise<T>
  ): Promise<T> {
    const auth = this.authOf(context);

    try {
      return await send(auth);
    } catch (error) {
      if (!(error instanceof UpstreamStatusError)) {
        throw error;
      }

      if (error.status === 401 || error.status === 403) {
        throw new SourceError(
          this.info.auth === "none" || auth.params ? "forbidden" : "credentials_required",
          `${this.info.name} refused the request${auth.params ? "; check the API key" : ""}.`,
          { cause: error }
        );
      }

      throw new SourceError("upstream_unavailable", `${this.info.name} refused the request (${error.status}).`, {
        cause: error,
      });
    }
  }
}
