import { z } from "zod";

import { voteValueSchema } from "./actions";
import { postIdSchema } from "./post-id";
import { sourceIdSchema } from "./source";
import { tagCountSchema, tagSchema } from "./tag";

export const ratingSchema = z.enum(["g", "s", "q", "e"]);
export type Rating = z.infer<typeof ratingSchema>;

/**
 * Ratings that Safe mode lets through: general only. `g` is the safest tier a Source has, so a Source with three tiers
 * (e621, Moebooru) reports its `safe` as `g`, and `s` (sensitive) exists only on Danbooru and Gelbooru-family Sources.
 */
export const safeRatings: readonly Rating[] = ["g"];

export const mediaKindSchema = z.enum(["image", "gif", "video"]);
export type MediaKind = z.infer<typeof mediaKindSchema>;

/** One resized image under a signed URL (a Rendition). `srcset` is built from a list of these. */
export const renditionSchema = z.object({
  url: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type Rendition = z.infer<typeof renditionSchema>;

export const videoMimeTypeSchema = z.enum(["video/mp4", "video/webm"]);
export type VideoMimeType = z.infer<typeof videoMimeTypeSchema>;

export const postSchema = z.object({
  id: postIdSchema,
  source: sourceIdSchema,
  /** The id on the Source itself. */
  sourceId: z.string(),
  rating: ratingSchema,
  /** UTC. Sources report local offsets; the API normalizes so every client parses one shape. */
  createdAt: z.iso.datetime(),
  score: z.number().int(),
  favCount: z.number().int().nonnegative().nullable(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  kind: mediaKindSchema,
  tags: z.array(tagSchema),
  /** Where the artwork came from (pixiv, twitter...), when the Source says. */
  originUrl: z.string().nullable(),
  /** The post's own page on the Source. */
  pageUrl: z.string(),
  /** Seconds. Only videos have one, and only when the Source says. */
  duration: z.number().nonnegative().nullable(),
  /** Present for videos: stream the original from `GET /media/video/:id`, with range requests. */
  video: z.object({ mimeType: videoMimeTypeSchema }).nullable(),
  /** The Blacklist entry this Post matches for the asking Account, or null. Set when the Account's mode is blur, or when it opens a Post it would hide. */
  blacklistedBy: z.string().nullable(),
  renditions: z.object({
    /** Small, aspect-preserving stills; for the grid. Ascending width. */
    thumb: z.array(renditionSchema).min(1),
    /** Large; for the detail view. Ascending width. A gif's are animated; a video's are its poster. */
    display: z.array(renditionSchema).min(1),
    /** The same stills as `display` in AVIF, for browsers that take it. Null for gifs and videos, which cannot be AVIF stills of themselves. */
    displayAvif: z.array(renditionSchema).min(1).nullable(),
    /** A still of a gif or a video, for before it plays or when motion is reduced. Null for images. */
    poster: z.array(renditionSchema).min(1).nullable(),
    /** A tiny blurred stand-in, shown while the real image loads. */
    placeholder: renditionSchema,
  }),
});
export type Post = z.infer<typeof postSchema>;

/** What the grid shows of the viewer's own state on a Post: whether it is in their Favorites, and their Vote. */
export const postCardMineSchema = z.object({
  favorite: z.boolean(),
  vote: voteValueSchema,
});
export type PostCardMine = z.infer<typeof postCardMineSchema>;

/**
 * A Post as a grid tile draws it: the still, the badges, the tags the sidebar counts and the viewer's own state.
 * What only the detail view reads (the large renditions, dates, addresses, tag counts) comes with `GET /posts/:id/detail`.
 */
export const postCardSchema = postSchema
  .omit({ createdAt: true, originUrl: true, pageUrl: true, tags: true, renditions: true })
  .extend({
    /** The first artist and first character the Post carries, which the tile names. */
    artist: z.string().nullable(),
    character: z.string().nullable(),
    /** The names of every tag, for a visitor only: their Blacklist lives in the browser and matches on them. Null for an Account, whose Blacklist the API applies. */
    tagNames: z.array(z.string()).nullable(),
    renditions: postSchema.shape.renditions.pick({ thumb: true, poster: true, placeholder: true }).extend({
      /** A gif's moving rendition, shown while the pointer is over its tile. Null for everything else. */
      animated: postSchema.shape.renditions.shape.display.nullable(),
    }),
    /** Null for a visitor, who keeps nothing here. */
    mine: postCardMineSchema.nullable(),
  });
export type PostCard = z.infer<typeof postCardSchema>;

export function pageSchema<TItem extends z.ZodType>(item: TItem) {
  return z.object({
    items: z.array(item),
    /** Opaque; pass it back as `cursor`. Null on the last page. */
    nextCursor: z.string().nullable(),
  });
}

/** What the API did with the Query, so the UI can show it: what the Source was asked and what was decided here. */
export const appliedQuerySchema = z.object({
  /** True when the text went to the Source untouched. */
  raw: z.boolean(),
  /** The Query as the Source received it, without the Safe mode rating the backend adds. */
  upstream: z.string(),
  /** Terms applied here to the Posts the Source returned. Empty in raw mode. */
  local: z.array(z.string()),
  /** Safe mode was enforced for this request. */
  safe: z.boolean(),
});
export type AppliedQuery = z.infer<typeof appliedQuerySchema>;

/** A page of cards, as a grid draws them. */
export const cardPageSchema = pageSchema(postCardSchema).extend({
  /** The tags of the Posts of this page with how many carry each, the most common first, at most 40 per category. Add pages together to count a list. */
  tagCounts: z.array(tagCountSchema),
});

/**
 * A page can hold fewer Posts than asked, even none, while `nextCursor` is set: local filtering dropped the
 * rest of what the Source returned. Keep loading until the cursor is null.
 */
export const postPageSchema = cardPageSchema.extend({
  applied: appliedQuerySchema,
  /** Posts of this page the Blacklist removed (mode hide). They do not count toward the page size. */
  hidden: z.number().int().nonnegative(),
  /** On the first page for an Account: the id of its Follow of this exact search, or null. Absent on later pages and for a visitor. */
  follow: z.object({ id: z.string() }).nullable().optional(),
});
export type PostPage = z.infer<typeof postPageSchema>;

/** The posts behind the login and register art: the same list for every visitor, kept for an hour. */
export const showcaseSchema = z.object({ items: z.array(postSchema) });
export type Showcase = z.infer<typeof showcaseSchema>;
