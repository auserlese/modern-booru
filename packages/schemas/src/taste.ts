import { z } from "zod";

import { pageSchema, postSchema } from "./post";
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

export const forYouPageSchema = pageSchema(postSchema).extend({
  /** Why each Post of `items` is there, by id. */
  why: z.record(z.string(), forYouWhySchema),
  /** False while the Account has too few Favorites and Votes; the feed is empty then. */
  ready: z.boolean(),
  hidden: z.number().int().nonnegative(),
});
export type ForYouPage = z.infer<typeof forYouPageSchema>;

/** Favorites and Votes the feed needs before it ranks anything. */
export const TASTE_MIN_LIKES = 5;
