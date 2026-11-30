import type { QueryCapabilities, TagRelations } from "@unibooru/query";
import type {
  Capability,
  Comment,
  HistoryKind,
  Post,
  PostPage,
  SourceId,
  SourceInfo,
  Tag,
  TagCategory,
  VoteValue,
} from "@unibooru/schemas";
import { poolSchema, postSchema, tagSchema, videoMimeTypeSchema } from "@unibooru/schemas";
import { z } from "zod";

import type { RequestContext, SourceCredential } from "./credentials";

/** An image as the Source's CDN serves it. Never sent to the browser: the URL builder turns it into a signed Rendition. */
export const upstreamImageSchema = z.object({
  url: z.url(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type UpstreamImage = z.infer<typeof upstreamImageSchema>;

/** The original video file on the Source's CDN. Resolved server side by PostId; never sent to the browser. */
export const upstreamVideoSchema = z.object({
  url: z.url(),
  mimeType: videoMimeTypeSchema,
  /** Bytes. Range requests are answered against it. */
  size: z.number().int().positive(),
});
export type UpstreamVideo = z.infer<typeof upstreamVideoSchema>;

/** A Post as an adapter normalizes it: everything except the delivery URLs, which are our business, not the Source's. */
export const sourcePostSchema = postSchema.omit({ renditions: true, video: true, blacklistedBy: true }).extend({
  media: z.object({
    thumb: z.array(upstreamImageSchema).min(1),
    /** What the detail view shows. For a gif the animated original; for a video its poster. */
    display: z.array(upstreamImageSchema).min(1),
    /** Stills of a gif or a video; empty for images. */
    poster: z.array(upstreamImageSchema),
    video: upstreamVideoSchema.nullable(),
  }),
});
export type SourcePost = z.infer<typeof sourcePostSchema>;

export const sourcePageSchema = z.object({
  items: z.array(sourcePostSchema),
  nextCursor: z.string().nullable(),
});
export type SourcePage = z.infer<typeof sourcePageSchema>;

export const sourceTagListSchema = z.array(tagSchema);

/** A Pool as an adapter normalizes it: the cover is still a SourcePost, signed into Renditions by the service. */
export const sourcePoolSchema = poolSchema.extend({ cover: sourcePostSchema.nullable() });
export type SourcePool = z.infer<typeof sourcePoolSchema>;

export const sourcePoolPageSchema = z.object({
  items: z.array(sourcePoolSchema),
  nextCursor: z.string().nullable(),
});
export type SourcePoolPage = z.infer<typeof sourcePoolPageSchema>;

/** One page of a Pool's Posts in Pool order, and where in the Pool it starts. */
export const sourcePoolPostsSchema = sourcePageSchema.extend({ offset: z.number().int().nonnegative() });
export type SourcePoolPosts = z.infer<typeof sourcePoolPostsSchema>;

/** A note as the Source stores it: pixels of the Post's original image and its own markup. The service converts both. */
export const upstreamNoteSchema = z.object({
  id: z.string(),
  x: z.number().nonnegative(),
  y: z.number().nonnegative(),
  width: z.number().nonnegative(),
  height: z.number().nonnegative(),
  body: z.string(),
  version: z.number().int().nonnegative().nullable(),
  updatedAt: z.string().nullable(),
});
export type UpstreamNote = z.infer<typeof upstreamNoteSchema>;
export const upstreamNoteListSchema = z.array(upstreamNoteSchema);

/** What a Source knows about some tag names: renames, implied tags (the whole closure) and post counts. */
export const tagKnowledgeSchema = z.object({
  aliases: z.record(z.string(), z.string()),
  implications: z.record(z.string(), z.array(z.string())),
  /** Set when the relations came from the Tag catalog and left out implications too young to trust (ADR 0014). */
  deferred: z.boolean().optional(),
  counts: z.record(z.string(), z.number().int().nonnegative()),
});
export type TagKnowledge = z.infer<typeof tagKnowledgeSchema>;

export type ListPostsParams = {
  /** The Query in the Source's own syntax: compiled from ours, or the user's raw text. Safe mode is added by the adapter. */
  query: string;
  /** An adapter-encoded cursor from a previous page, or null for the first page. */
  cursor: string | null;
  limit: number;
  /** Safe mode: the adapter must return only safe ratings. */
  safe: boolean;
  context?: RequestContext;
};

/**
 * The writes a Source takes through its API, signed with the writer's own Credential (never the server's).
 * Each repeats safely: it ends with the Source in the asked state however often it runs. A member is present
 * only when it is implemented and tested, and `capabilitiesOf` turns the members into the Capabilities we report.
 */
export type SourceWrites = {
  favorite?(this: void, nativeId: string, on: boolean, credential: SourceCredential): Promise<void>;
  vote?(this: void, nativeId: string, value: VoteValue, credential: SourceCredential): Promise<void>;
  comment?(this: void, nativeId: string, body: string, credential: SourceCredential): Promise<void>;
};

/** How a long Catalog refresh is spread out: `pagesPerBurst` requests back to back, then a pause of `pauseMs` give or take `jitter`. */
export type SweepPacing = {
  pagesPerBurst: number;
  pauseMs: number;
  /** Fraction of the pause the wait may stray either way, so bursts do not land on a fixed beat. */
  jitter: number;
  /** A finished sweep is not started again by the schedule before this long (a nudge starts one anyway). */
  sweepEveryMs: number;
};

export type CatalogResume = { cursor?: string; report(cursor: string): void };

/** One tag as the Tag catalog stores it. */
export type CatalogTag = {
  name: string;
  category: TagCategory;
  postCount: number;
  /** The Source's own category code or name when it tells apart more than our five categories. */
  sourceCategory?: string | null;
};

/** One alias or implication as the Tag catalog stores it. */
export type CatalogRelation = {
  kind: "alias" | "implication";
  antecedent: string;
  consequent: string;
  /** When the Source created it, not when we first saw it. */
  createdAt: Date;
};

/** Read endpoints a Source offers beyond Posts and Tags. A member is present only when it is implemented and tested. */
export type SourceReads = {
  pools?: {
    listPools(params: { q: string; cursor: string | null; limit: number; context?: RequestContext }): Promise<SourcePoolPage>;
    /** Throws `not_found` for a missing Pool. */
    getPool(nativeId: string, context?: RequestContext): Promise<SourcePool>;
    /** A page in the Pool's own order. Throws `not_found` for a missing Pool. */
    listPoolPosts(
      nativeId: string,
      params: { cursor: string | null; limit: number; context?: RequestContext }
    ): Promise<SourcePoolPosts>;
  };
  notes?: {
    /** Active notes of the Post, in the Source's pixels. */
    listNotes(nativeId: string, context?: RequestContext): Promise<UpstreamNote[]>;
  };
  /**
   * Searches that list one account's own Favorites and Votes, by kind, in the Source's syntax. Only kinds the
   * Source lets us tell apart; the history import reads them page by page with that Credential.
   */
  history?: {
    searches(login: string): Partial<Record<HistoryKind, string>>;
  };
  /**
   * Every tag the Source has, in pages, for the Catalog refresh. It is a full rescan: a tag the scan does not
   * return is gone from the Source. Pages may include tags with no Posts; the refresh drops them. Throws `SourceError`
   * when the Source cannot be read, so a failed scan never looks like an empty Source.
   */
  catalog?: {
    /**
     * Present when one full sweep is too long to run in one go: the refresh then reads it in bursts with a pause
     * between them, resuming from the cursor `scan` reports, instead of one constant stream (ADR 0014).
     */
    pacing?: SweepPacing;
    /**
     * Whether `scan(since)` can return only what changed after `since`. Such a scan is a delta: tags it does not
     * return are untouched, not gone, and a returned tag with no Posts left is removed from the catalog.
     */
    incremental?: boolean;
    /**
     * `resume` is only for a paced catalog: `cursor` is where an earlier scan stopped (absent for the start), and
     * the scan calls `report` with the position after each page it is about to yield. Other adapters ignore it.
     */
    scan(since?: Date, resume?: CatalogResume): AsyncIterable<CatalogTag[]>;
  };
  /** Every active alias and implication the Source has, in pages, for the Catalog refresh. Throws `SourceError` when it cannot be read. */
  relations?: {
    scan(): AsyncIterable<CatalogRelation[]>;
  };
  /** The Source's own image search by Post id (Danbooru IQDB). Never signed with a Credential. */
  imageSearch?: {
    findSimilarImages(nativeId: string): Promise<{ post: SourcePost; similarity: number }[]>;
  };
};

/**
 * What we do through the API today, derived from what the adapter implements, so the list cannot overstate.
 * `similar` is ours for every Source: tag overlap over its own search, so it needs no member.
 */
export function capabilitiesOf(writes: SourceWrites, readsComments: boolean, reads: SourceReads = {}): Capability[] {
  return [
    ...(reads.pools ? (["pools"] as const) : []),
    ...(reads.notes ? (["notes"] as const) : []),
    "similar" as const,
    ...(reads.imageSearch ? (["reverse_search"] as const) : []),
    ...(writes.favorite ? (["favorite"] as const) : []),
    ...(writes.vote ? (["vote"] as const) : []),
    ...(writes.comment ? (["comment"] as const) : []),
    ...(readsComments ? (["comment_read"] as const) : []),
  ];
}

/**
 * One adapter per Source (ADR 0008). It owns the Source's HTTP details and cursor encoding and returns
 * normalized models. It throws `SourceError` for anything the UI should render, `credentials_required` when its
 * Source needs a key and neither the request nor the server has one. Every adapter must pass
 * `runAdapterContract` (test/adapter-contract.ts).
 */
export type SourceAdapter = {
  readonly info: SourceInfo;
  readonly writes: SourceWrites;
  readonly reads: SourceReads;
  /** What this Source's search can do; the Query compiler reads it (ADR 0006). */
  readonly query: QueryCapabilities;
  listPosts(params: ListPostsParams): Promise<SourcePage>;
  /** Throws `not_found` for a missing Post. */
  getPost(
    sourceId: string,
    context?: RequestContext,
    options?: {
      /** Counts the caller already holds (the Tag catalog); an adapter that patches the Post's tags asks its Source only for the names this misses. */
      localCounts?: (names: string[]) => Promise<Record<string, number>>;
    }
  ): Promise<SourcePost>;
  /** Throws `not_found` for a missing Tag. */
  getTag(name: string, context?: RequestContext): Promise<Tag>;
  autocompleteTags(prefix: string, limit: number, context?: RequestContext): Promise<Tag[]>;
  /** The Post's comments, oldest first. Absent when the Source gives no read access. */
  listComments?(nativeId: string, context?: RequestContext): Promise<Comment[]>;
  /** Aliases, implications and counts for tag names, used when a Query must be split between Source and us. */
  tagKnowledge(
    names: readonly string[],
    context?: RequestContext,
    /** Counts the caller already holds (the Tag catalog); an adapter that honours it asks its Source only for the names this misses. */
    options?: {
      localCounts?: (names: string[]) => Promise<Record<string, number>>;
      /** Aliases and implications the caller already holds (the Tag catalog); an adapter that honours it does not ask its Source for them. */
      localRelations?: (names: string[]) => Promise<TagRelations & { deferred: boolean }>;
    }
  ): Promise<TagKnowledge>;
};

export type { Post, PostPage, SourceId };
