import { z } from "zod";

import { syncSchema } from "./actions";
import { pageSchema, postSchema } from "./post";
import { postIdSchema } from "./post-id";
import { sourceIdSchema } from "./source";

export const COLLECTION_NAME_MAX = 60;
export const SAVED_SEARCH_NAME_MAX = 60;
export const BLACKLIST_TERM_MAX = 100;
export const BLACKLIST_MAX_ENTRIES = 500;
export const COLLECTIONS_MAX = 200;
export const SAVED_SEARCHES_MAX = 200;

const nameSchema = (max: number) => z.string().trim().min(1).max(max);

/** `favorites` is the Account's special Collection: one per Account, created lazily, never renamed or deleted. */
export const collectionKindSchema = z.enum(["favorites", "user"]);
export type CollectionKind = z.infer<typeof collectionKindSchema>;

export const collectionSchema = z.object({
  /** A uuid. The literal `favorites` is accepted in its place by every collection route. */
  id: z.string(),
  kind: collectionKindSchema,
  /** For `favorites` this is a stable English label; the UI shows its own translation. */
  name: z.string(),
  itemCount: z.number().int().nonnegative(),
  /** Up to four thumbnails (newest first) for a cover; the Posts are as the snapshot knew them. */
  covers: z.array(postSchema.shape.renditions.shape.thumb.element).max(4),
  /** The Sources its items come from, the one with the most items first. */
  sources: z.array(sourceIdSchema),
  /** When a Post was last added; null while it is empty. Drives "recently updated". */
  lastAddedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type Collection = z.infer<typeof collectionSchema>;

export const collectionListSchema = z.object({ items: z.array(collectionSchema) });
export type CollectionList = z.infer<typeof collectionListSchema>;

export const createCollectionSchema = z.object({ name: nameSchema(COLLECTION_NAME_MAX) });
export const renameCollectionSchema = createCollectionSchema;

/** `gone`: the Source no longer has the Post, so only the snapshot is left (a tombstone). */
export const collectionItemStatusSchema = z.enum(["live", "gone"]);
export type CollectionItemStatus = z.infer<typeof collectionItemStatusSchema>;

export const collectionItemSchema = z.object({
  postId: postIdSchema,
  addedAt: z.iso.datetime(),
  status: collectionItemStatusSchema,
  /** When the snapshot was last read from the Source. */
  snapshotAt: z.iso.datetime(),
  /** The Post as the snapshot knew it. For a `gone` item this is all that is left. */
  post: postSchema,
  /** For an item of Favorites: where the push to the Source stands. Null in any other Collection. */
  sync: syncSchema.nullable(),
});
export type CollectionItem = z.infer<typeof collectionItemSchema>;

export const collectionItemPageSchema = pageSchema(collectionItemSchema).extend({
  /** Items left out of this page: the Blacklist (mode hide) or Safe mode. */
  hidden: z.number().int().nonnegative(),
});
export type CollectionItemPage = z.infer<typeof collectionItemPageSchema>;

export const MEMBERSHIP_MAX_POSTS = 100;

export const collectionItemSortSchema = z.enum(["newest", "oldest"]);
export type CollectionItemSort = z.infer<typeof collectionItemSortSchema>;

/** `copy` and `move` need a target Collection (`favorites` or a uuid); `remove` does not. */
export const collectionBatchSchema = z
  .object({
    action: z.enum(["remove", "copy", "move"]),
    postIds: z.array(z.string().min(1).max(60)).min(1).max(MEMBERSHIP_MAX_POSTS),
    to: z.union([z.literal("favorites"), z.uuid()]).optional(),
  })
  .refine((batch) => batch.action === "remove" || batch.to !== undefined, {
    message: "`to` is required to copy or move.",
    path: ["to"],
  });
export type CollectionBatch = z.infer<typeof collectionBatchSchema>;

export const collectionBatchResultSchema = z.object({
  /** Posts the batch changed: removed, or newly put in the target. Posts already there do not count. */
  done: z.number().int().nonnegative(),
});
export type CollectionBatchResult = z.infer<typeof collectionBatchResultSchema>;

/** For each asked Post, the ids of the Account's Collections that hold it. Posts in none are absent. */
export const membershipSchema = z.object({
  memberships: z.record(z.string(), z.array(z.string())),
});
export type Membership = z.infer<typeof membershipSchema>;

/** Where a Blacklist entry applies: one Source, or all of them. */
export const blacklistScopeSchema = sourceIdSchema.nullable();

export const blacklistEntrySchema = z.object({
  id: z.string(),
  /** A Query that must name at least one required term (`tag`, `a b`, `rating:e`, `score:<0`). */
  term: z.string(),
  /** Null means all Sources. */
  source: blacklistScopeSchema,
  createdAt: z.iso.datetime(),
});
export type BlacklistEntry = z.infer<typeof blacklistEntrySchema>;

export const blacklistSchema = z.object({ items: z.array(blacklistEntrySchema) });
export type Blacklist = z.infer<typeof blacklistSchema>;

export const createBlacklistEntrySchema = z.object({
  term: z.string().trim().min(1).max(BLACKLIST_TERM_MAX),
  source: blacklistScopeSchema.default(null),
});

export const savedSearchSchema = z.object({
  id: z.string(),
  source: sourceIdSchema,
  name: z.string(),
  q: z.string(),
  raw: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type SavedSearch = z.infer<typeof savedSearchSchema>;

export const savedSearchListSchema = z.object({ items: z.array(savedSearchSchema) });
export type SavedSearchList = z.infer<typeof savedSearchListSchema>;

export const createSavedSearchSchema = z.object({
  source: sourceIdSchema,
  name: nameSchema(SAVED_SEARCH_NAME_MAX),
  q: z.string().max(500),
  raw: z.boolean().default(false),
});
export const renameSavedSearchSchema = z.object({ name: nameSchema(SAVED_SEARCH_NAME_MAX) });

export const IMPORT_FAVORITES_MAX = 50;
export const IMPORT_BLACKLIST_MAX = 100;

/** What an anonymous browser kept locally, offered once at first login. Favorites come in batches of `IMPORT_FAVORITES_MAX`. */
export const importLocalSchema = z.object({
  favorites: z.array(postIdSchema).max(IMPORT_FAVORITES_MAX).default([]),
  blacklist: z.array(createBlacklistEntrySchema).max(IMPORT_BLACKLIST_MAX).default([]),
});
export type ImportLocal = z.infer<typeof importLocalSchema>;

export const importResultSchema = z.object({
  favoritesAdded: z.number().int().nonnegative(),
  /** Posts the Source no longer has, or could not be read right now. */
  favoritesSkipped: z.number().int().nonnegative(),
  blacklistAdded: z.number().int().nonnegative(),
  blacklistSkipped: z.number().int().nonnegative(),
});
export type ImportResult = z.infer<typeof importResultSchema>;
