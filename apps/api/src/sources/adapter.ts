import type { QueryCapabilities } from "@nocturne/query";
import type { Capability, Comment, Post, PostPage, SourceId, SourceInfo, Tag, VoteValue } from "@nocturne/schemas";
import { poolSchema, postSchema, tagSchema, videoMimeTypeSchema } from "@nocturne/schemas";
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
  getPost(sourceId: string, context?: RequestContext): Promise<SourcePost>;
  /** Throws `not_found` for a missing Tag. */
  getTag(name: string, context?: RequestContext): Promise<Tag>;
  autocompleteTags(prefix: string, limit: number, context?: RequestContext): Promise<Tag[]>;
  /** The Post's comments, oldest first. Absent when the Source gives no read access. */
  listComments?(nativeId: string, context?: RequestContext): Promise<Comment[]>;
  /** Aliases, implications and counts for tag names, used when a Query must be split between Source and us. */
  tagKnowledge(names: readonly string[], context?: RequestContext): Promise<TagKnowledge>;
};

export type { Post, PostPage, SourceId };
