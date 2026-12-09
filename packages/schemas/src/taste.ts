import { z } from "zod";

import { cardPageSchema, postCardSchema, postSchema } from "./post";
import { sourceIdSchema } from "./source";
import { tagCategorySchema } from "./tag";

/** What the For You feed needs to know about a Tag of a rated Post: its name and category, no counts. */
export const tasteTagSchema = z.object({ name: z.string(), category: tagCategorySchema });
export type TasteTag = z.infer<typeof tasteTagSchema>;

/** A tag and how strongly the Account's Favorites and Votes lean to it: above 0 liked, below 0 disliked. */
export const tasteAffinitySchema = z.object({
  name: z.string(),
  category: tagCategorySchema,
  /** Roughly -1 to 1; shrunk toward 0 for tags seen on few Posts. */
  affinity: z.number(),
  /** Rated Posts that carry the tag. */
  posts: z.number().int().positive(),
});
export type TasteAffinity = z.infer<typeof tasteAffinitySchema>;

/** The tag categories a taste is read in: who draws, who is drawn, what from, and everything else. */
export const TASTE_GROUPS = ["artist", "character", "copyright", "general"] as const;
export const tasteGroupSchema = z.enum(TASTE_GROUPS);
export type TasteGroup = z.infer<typeof tasteGroupSchema>;

/** Two tags the Account likes together more than each explains alone, with the Posts that carry both. */
export const tastePairSchema = z.object({
  a: tasteTagSchema,
  b: tasteTagSchema,
  posts: z.number().int().positive(),
});
export type TastePair = z.infer<typeof tastePairSchema>;

/** The Account's taste as the For You feed reads it. */
export const tasteProfileSchema = z.object({
  /** Posts the Account liked (a Favorite or an up Vote, net). */
  liked: z.number().int().nonnegative(),
  /** Posts the Account disliked (a down Vote, net). */
  disliked: z.number().int().nonnegative(),
  /** True once the feed has enough to rank by. */
  ready: z.boolean(),
  likes: z.array(tasteAffinitySchema),
  dislikes: z.array(tasteAffinitySchema),
  /** The most-liked tags of each category, strongest first. */
  leaders: z.object({
    artist: z.array(tasteAffinitySchema),
    /** Voice actors, told apart from the artists by the `_(voice_actor)` ending of their tag. */
    voiceActor: z.array(tasteAffinitySchema),
    character: z.array(tasteAffinitySchema),
    copyright: z.array(tasteAffinitySchema),
    general: z.array(tasteAffinitySchema),
  }),
  /** Combinations the Account likes, strongest first. */
  pairs: z.array(tastePairSchema),
  /** Posts the Account favorited, and Posts it up-voted (a Post can be both). */
  favorites: z.number().int().nonnegative(),
  upVotes: z.number().int().nonnegative(),
  /** When the Account first rated a Post here, or null with no ratings. */
  since: z.iso.datetime().nullable(),
  /** How the liking splits across categories, each 0 to 1, summing to 1 (all 0 with nothing liked). */
  mix: z.object({ artist: z.number(), character: z.number(), copyright: z.number(), general: z.number() }),
  /** How much of the liking the ten strongest tags carry, 0 to 1: high is a narrow taste, low a wide one. */
  focus: z.number(),
  /** Tags the Account has leaned into more in the last `RISING_DAYS` days than over its whole history. `affinity` is the recent one. */
  rising: z.array(tasteAffinitySchema),
  /** Posts liked in the last `RISING_DAYS` days. */
  recentLiked: z.number().int().nonnegative(),
  /** Favorites to show as pictures of the taste: the ones `covers` and `recent` name. */
  shelf: z.array(postCardSchema),
  /** For a tag name, or two names joined by `|` for a pair, the ids of the shelf Posts that carry it, newest first; the first is its picture. Absent when no Favorite carries it. */
  covers: z.record(z.string(), z.array(z.string())),
  /** The newest Favorites, newest first, by id. */
  recent: z.array(z.string()),
});
export type TasteProfile = z.infer<typeof tasteProfileSchema>;

export const forYouItemSchema = z.object({
  post: postSchema,
  /** The Account's own tags that put this Post here, strongest first. Empty for an exploration pick. */
  because: z.array(z.string()),
  /** True for a Post picked from outside the Account's strongest tastes, to keep learning. */
  explore: z.boolean(),
});
export type ForYouItem = z.infer<typeof forYouItemSchema>;

export const forYouWhySchema = z.object({
  /** The Account's own tags that put the Post there, strongest first. */
  because: z.array(z.string()),
  explore: z.boolean(),
});

export const forYouPageSchema = cardPageSchema.extend({
  /** Why each Post of `items` is there, by id. */
  why: z.record(z.string(), forYouWhySchema),
  /** False while the Account has too few Favorites and Votes; the feed is empty then. */
  ready: z.boolean(),
  hidden: z.number().int().nonnegative(),
});
export type ForYouPage = z.infer<typeof forYouPageSchema>;

/** The most Posts one report of seen Posts may name. */
export const FOR_YOU_SEEN_MAX = 100;

/** Served Posts the Account's page showed on screen, as it reports them. */
export const forYouSeenBodySchema = z.object({
  source: sourceIdSchema,
  postIds: z.array(z.string().min(1).max(200)).min(1).max(FOR_YOU_SEEN_MAX),
});
export type ForYouSeenBody = z.infer<typeof forYouSeenBodySchema>;

/** Posts the Account liked that carry every one of some tags, newest first, and how many it liked in all. */
export const tastePostsSchema = z.object({
  items: z.array(postCardSchema),
  total: z.number().int().nonnegative(),
});
export type TastePosts = z.infer<typeof tastePostsSchema>;

/** Favorites and Votes the feed needs before it ranks anything. */
export const TASTE_MIN_LIKES = 5;

/** The window "lately" looks at, in days. */
export const RISING_DAYS = 30;
