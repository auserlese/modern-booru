import type { TagCategory } from "@unibooru/schemas";
import { z } from "zod";

// Gelbooru's DAPI and Gelbooru 0.2 (Safebooru) share one family of answers. Only the fields we read are listed,
// and numbers are coerced because the family writes the same number as 5 or "5" depending on the field and the build.

const flag = z.union([z.boolean(), z.number(), z.string()]);

export const dapiPostSchema = z.object({
  id: z.coerce.number().int().positive(),
  /** `Mon Feb 01 12:00:00 -0600 2021`. Gelbooru 0.2 builds omit it and carry `change` instead. */
  created_at: z.string().optional(),
  /** Unix seconds of the last change. */
  change: z.coerce.number().optional(),
  /** Null on a post nobody scored yet. */
  score: z.coerce.number().int().nullish(),
  width: z.coerce.number().int().positive(),
  height: z.coerce.number().int().positive(),
  md5: z.string().optional(),
  /** Gelbooru 0.2 spells it `hash`. */
  hash: z.string().optional(),
  /** A number on Safebooru ("4187"), a path on Gelbooru ("ab/cd"). */
  directory: z.coerce.string().optional(),
  image: z.string().optional(),
  rating: z.string(),
  source: z.string().nullish(),
  tags: z.string(),
  file_url: z.string().optional(),
  preview_url: z.string().optional(),
  sample_url: z.string().optional(),
  /** 0 when the site has no such file (observed on Safebooru by the contract check). */
  preview_width: z.coerce.number().int().nonnegative().optional(),
  /** 0 when the site has no such file (observed on Safebooru by the contract check). */
  preview_height: z.coerce.number().int().nonnegative().optional(),
  /** 0 when the site has no such file (observed on Safebooru by the contract check). */
  sample_width: z.coerce.number().int().nonnegative().optional(),
  /** 0 when the site has no such file (observed on Safebooru by the contract check). */
  sample_height: z.coerce.number().int().nonnegative().optional(),
  /** Whether a sample file exists. */
  sample: flag.optional(),
  status: z.string().optional(),
});
export type DapiPost = z.infer<typeof dapiPostSchema>;

const attributesSchema = z.object({
  limit: z.coerce.number().optional(),
  offset: z.coerce.number().optional(),
  count: z.coerce.number().optional(),
});

type PostPage = { posts: DapiPost[]; count: number | null };

const pageOf = (posts: DapiPost[], count: number | null): PostPage => ({ posts, count });

/**
 * Safebooru answers rows for posts that do not exist (observed 2026-11: `id` 999999999 and 14029915 with `width`,
 * `height`, `rating`, `directory`, `hash` and `image` all null and file URLs ending in `images//`). A row that is not
 * a post is dropped alone, so one ghost does not fail the page. A page that holds only ghosts is an empty page,
 * and the contract check reports a front page that comes back empty.
 */
const dapiRowSchema = dapiPostSchema.nullable().catch(null);

const withoutGhosts = (rows: (DapiPost | null)[]) => rows.filter((row): row is DapiPost => row !== null);

/** Gelbooru wraps the list; Gelbooru 0.2 answers the bare array. An empty page leaves `post` out, or answers an empty body. */
export const dapiPostPageSchema = z.union([
  z.array(dapiRowSchema).transform((rows) => pageOf(withoutGhosts(rows), null)),
  z
    .object({ "@attributes": attributesSchema.optional(), post: z.array(dapiRowSchema).optional() })
    .transform((page) => pageOf(withoutGhosts(page.post ?? []), page["@attributes"]?.count ?? null)),
  z.null().transform(() => pageOf([], null)),
  z.literal("").transform(() => pageOf([], null)),
]);

// Tag type codes of the 0.2 family: 0 tag, 1 artist, 2 deprecated, 3 copyright, 4 character, 5 metadata, 6 deprecated.
const categoryByCode = new Map<number, TagCategory>([
  [0, "general"],
  [1, "artist"],
  [3, "copyright"],
  [4, "character"],
  [5, "meta"],
]);

export function dapiCategory(code: number): TagCategory {
  return categoryByCode.get(code) ?? "general";
}

export const dapiTagSchema = z.object({
  /** The cursor of a catalog sweep (`after_id`); absent from a build that does not number its tags. */
  id: z.coerce.number().int().positive().optional(),
  name: z.string(),
  count: z.coerce.number().int().nonnegative(),
  type: z.coerce.number().int(),
});
export type DapiTag = z.infer<typeof dapiTagSchema>;

export const dapiTagPageSchema = z.union([
  z.object({ tag: z.array(dapiTagSchema).optional() }).transform((page) => page.tag ?? []),
  z.array(dapiTagSchema),
  z.null().transform((): DapiTag[] => []),
  z.literal("").transform((): DapiTag[] => []),
]);

/**
 * Gelbooru 0.2 answers tags in XML only: `<tag type="0" count="12" name="scenery" ambiguous="false" id="5"/>`.
 * The attributes are read by name, so their order does not matter, and entities in the name are left for the caller.
 */
export function parseTagXml(xml: string): DapiTag[] {
  const rows: DapiTag[] = [];

  for (const element of xml.matchAll(/<tag\b([^>]*?)\/?>/g)) {
    const attributes = new Map(
      [...(element[1] ?? "").matchAll(/([\w-]+)="([^"]*)"/g)].map((match) => [match[1] ?? "", match[2] ?? ""])
    );
    const row = dapiTagSchema.safeParse({
      id: attributes.get("id"),
      name: attributes.get("name"),
      count: attributes.get("count"),
      type: attributes.get("type"),
    });

    if (row.success) {
      rows.push(row.data);
    }
  }

  return rows;
}

/** Comments from the XML a 0.2 site answers (`<comment id= post_id= body= creator= created_at= />`), attributes read by name. */
export function parseCommentXml(xml: string): Record<string, string>[] {
  return [...xml.matchAll(/<comment\b([^>]*?)\/?>/g)].map((element) =>
    Object.fromEntries(
      [...(element[1] ?? "").matchAll(/([\w-]+)="([^"]*)"/g)].map((match) => [match[1] ?? "", match[2] ?? ""])
    )
  );
}
