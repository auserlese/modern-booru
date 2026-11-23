import { z } from "zod";

import { pageSchema, postSchema, renditionSchema } from "./post";
import { postIdSchema } from "./post-id";
import { type SourceId, sourceIdSchema } from "./source";

/** Composite id of a Pool, `<source>:<native id>`, spelled like a PostId and never mixed with one. */
export const poolIdSchema = z
  .string()
  .regex(/^[a-z0-9]+:[A-Za-z0-9_-]+$/)
  .brand<"PoolId">();
export type PoolId = z.infer<typeof poolIdSchema>;

export function makePoolId(source: SourceId, nativeId: string | number): PoolId {
  return poolIdSchema.parse(`${source}:${nativeId}`);
}

/** Splits a composite Pool id, or returns null when it is malformed or names an unknown Source. */
export function parsePoolId(value: string): { source: SourceId; nativeId: string } | null {
  const [source, nativeId] = value.split(":");
  const parsedSource = sourceIdSchema.safeParse(source);

  return poolIdSchema.safeParse(value).success && parsedSource.success && nativeId
    ? { source: parsedSource.data, nativeId }
    : null;
}

export const poolCategorySchema = z.enum(["series", "collection"]);
export type PoolCategory = z.infer<typeof poolCategorySchema>;

export const poolSchema = z.object({
  id: poolIdSchema,
  source: sourceIdSchema,
  sourceId: z.string(),
  name: z.string(),
  /** Plain text. The Source's markup is stripped. */
  description: z.string(),
  postCount: z.number().int().nonnegative(),
  /** The curator's name, when the Source tells (Danbooru and Moebooru lists do not). */
  creator: z.string().nullable(),
  updatedAt: z.iso.datetime().nullable(),
  /** Series or one-off collection, where the Source tells. */
  category: poolCategorySchema.nullable(),
  /** The first Post of the Pool, for a cover. Null when the Pool is empty, the Source gives no cheap cover, or Safe mode hides it. */
  cover: postSchema.nullable(),
});
export type Pool = z.infer<typeof poolSchema>;

export const poolPageSchema = pageSchema(poolSchema);
export type PoolPage = z.infer<typeof poolPageSchema>;

/** One page of a Pool's Posts in the Pool's own order. */
export const poolPostsSchema = pageSchema(postSchema).extend({
  pool: poolSchema,
  /** Position (zero based) in the Pool of the first Post the Source returned for this page, for a "01 / 12" counter. */
  offset: z.number().int().nonnegative(),
  /** Posts of this page that Safe mode or the Blacklist removed. */
  hidden: z.number().int().nonnegative(),
});
export type PoolPosts = z.infer<typeof poolPostsSchema>;

const percent = z.number().min(0).max(100);

/** A translation note as a box over the image, in percent of the Post's original width and height. */
export const noteSchema = z.object({
  id: z.string(),
  x: percent,
  y: percent,
  width: percent,
  height: percent,
  /** Plain text with newlines. Never markup: render it as text. */
  body: z.string(),
  version: z.number().int().nonnegative().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export type Note = z.infer<typeof noteSchema>;

export const noteListSchema = z.object({
  postId: postIdSchema,
  items: z.array(noteSchema),
});
export type NoteList = z.infer<typeof noteListSchema>;

export const similarPostSchema = z.object({
  post: postSchema,
  /** How many of the `basis` Tags this Post also has. */
  shared: z.number().int().nonnegative(),
});

export const similarPostsSchema = z.object({
  /** The Tags the search used and ranked by, rarest first. */
  basis: z.array(z.string()),
  items: z.array(similarPostSchema),
});
export type SimilarPosts = z.infer<typeof similarPostsSchema>;

export const moreFromArtistSchema = z.object({
  /** The artist Tag the search used, or null when the Post has none. */
  artist: z.string().nullable(),
  items: z.array(postSchema),
});
export type MoreFromArtist = z.infer<typeof moreFromArtistSchema>;

export const reverseProviderSchema = z.enum(["iqdb", "saucenao"]);
export type ReverseProvider = z.infer<typeof reverseProviderSchema>;

export const reverseMatchSchema = z.object({
  provider: reverseProviderSchema,
  /** Where the match lives, as the UI shows it ("Danbooru", "Pixiv"). */
  sourceName: z.string(),
  /** An http(s) link to the match. */
  url: z.string(),
  /** 0 to 100. */
  similarity: z.number().min(0).max(100),
  /** A signed Rendition of the match, when it is a Post of one of our Sources. */
  thumbnail: renditionSchema.nullable(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
});
export type ReverseMatch = z.infer<typeof reverseMatchSchema>;

export const reverseSearchSchema = z.object({
  /** The providers that answered. */
  providers: z.array(reverseProviderSchema),
  items: z.array(reverseMatchSchema),
});
export type ReverseSearch = z.infer<typeof reverseSearchSchema>;
