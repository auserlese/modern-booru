import { z } from "zod";

import { pageSchema, postSchema } from "./post";
import { postIdSchema } from "./post-id";
import { sourceIdSchema } from "./source";

export const FOLLOWS_MAX = 200;
export const FOLLOW_QUERY_MAX = 500;
export const FEED_SEEN_MAX_POSTS = 100;

/** A single tag, or a whole Query the user saved or typed. */
export const followKindSchema = z.enum(["tag", "search"]);
export type FollowKind = z.infer<typeof followKindSchema>;

/**
 * Where the poll of what a Follow watches stands. `pending`: not read yet. `failed`: the last reads kept
 * failing, and it is still retried. `needs_credentials`: the Source wants a key and polling uses none of an
 * Account's own, so there is nothing to read with.
 */
export const followStateSchema = z.enum(["pending", "ok", "failed", "needs_credentials"]);
export type FollowState = z.infer<typeof followStateSchema>;

export const followSchema = z.object({
  id: z.string(),
  source: sourceIdSchema,
  kind: followKindSchema,
  /** The tag or the Query as the Account gave it. */
  q: z.string(),
  raw: z.boolean(),
  /** What identifies the watched search; the same for every Follow of it, whoever made it. */
  key: z.string(),
  state: followStateSchema,
  /** Last time the Source was read for it, or null. */
  polledAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type Follow = z.infer<typeof followSchema>;

export const followListSchema = z.object({ items: z.array(followSchema) });
export type FollowList = z.infer<typeof followListSchema>;

export const createFollowSchema = z
  .object({
    source: sourceIdSchema,
    kind: followKindSchema,
    q: z.string().trim().min(1).max(FOLLOW_QUERY_MAX),
    raw: z.boolean().default(false),
  })
  .refine((follow) => follow.kind !== "tag" || !/\s/.test(follow.q), {
    path: ["q"],
    message: "A tag has no spaces; use underscores.",
  });
export type CreateFollow = z.infer<typeof createFollowSchema>;

export const feedItemSchema = z.object({
  post: postSchema,
  /** Appeared after the Account followed it and has not been opened or marked seen. */
  new: z.boolean(),
});
export type FeedItem = z.infer<typeof feedItemSchema>;

export const feedPageSchema = pageSchema(feedItemSchema).extend({
  /** Posts left out of this page: the Blacklist (mode hide) or Safe mode. */
  hidden: z.number().int().nonnegative(),
});
export type FeedPage = z.infer<typeof feedPageSchema>;

export const feedSummarySchema = z.object({
  /** New Posts across every Follow, after the Blacklist and Safe mode. Counts at most `FEED_NEW_COUNT_MAX`. */
  newCount: z.number().int().nonnegative(),
  followCount: z.number().int().nonnegative(),
});
export type FeedSummary = z.infer<typeof feedSummarySchema>;
export const FEED_NEW_COUNT_MAX = 99;

export const markSeenSchema = z.object({ postIds: z.array(postIdSchema).min(1).max(FEED_SEEN_MAX_POSTS) });
