import type { TagCategory } from "@unibooru/schemas";
import { z } from "zod";

// e621's `v1=true` answer, the legacy shape the OpenAPI document at e621.wiki still describes in full: nested
// `file`, `preview`, `sample`, `score` and `tags` by category. The newer default shape (`files`, `stats`) is
// listed as a follow-up in docs/sources.md. Only the fields we read are listed.

const url = z.string().nullable();

export const e621PostSchema = z.object({
  id: z.number().int().positive(),
  created_at: z.string(),
  file: z.object({
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    ext: z.string(),
    size: z.number().int().nonnegative(),
    md5: z.string(),
    /** Null when the reader may not see the file: deleted, or needs a login. */
    url,
  }),
  preview: z.object({
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    url,
  }),
  sample: z.object({
    has: z.boolean(),
    width: z.number().int().positive().nullable(),
    height: z.number().int().positive().nullable(),
    url,
  }),
  score: z.object({ total: z.number().int() }),
  tags: z.object({
    general: z.array(z.string()).default([]),
    artist: z.array(z.string()).default([]),
    contributor: z.array(z.string()).default([]),
    copyright: z.array(z.string()).default([]),
    character: z.array(z.string()).default([]),
    species: z.array(z.string()).default([]),
    invalid: z.array(z.string()).default([]),
    meta: z.array(z.string()).default([]),
    lore: z.array(z.string()).default([]),
  }),
  rating: z.enum(["s", "q", "e"]),
  fav_count: z.number().int().nonnegative(),
  sources: z.array(z.string()).default([]),
  duration: z.number().nonnegative().nullish(),
  flags: z.object({ deleted: z.boolean() }).optional(),
});
export type E621Post = z.infer<typeof e621PostSchema>;

export const e621PostListSchema = z.object({ posts: z.array(e621PostSchema) });
export const e621SinglePostSchema = z.object({ post: e621PostSchema });

// e621's tag category codes (e621.wiki/tag-categories). Species and lore describe the content, so they read as
// general tags; contributor and invalid are bookkeeping, so they read as meta.
const categoryByCode = new Map<number, TagCategory>([
  [0, "general"],
  [1, "artist"],
  [2, "meta"],
  [3, "copyright"],
  [4, "character"],
  [5, "general"],
  [6, "meta"],
  [7, "meta"],
  [8, "general"],
]);

export const e621CategorySchema = z
  .number()
  .int()
  .transform((code): TagCategory => categoryByCode.get(code) ?? "general");

export const e621TagSchema = z.object({
  name: z.string(),
  post_count: z.number().int().nonnegative(),
  category: e621CategorySchema,
});

export const e621TagListSchema = z.array(e621TagSchema);

/** `antecedent_name` is set when the typed text was an alias of `name`. */
export const e621AutocompleteSchema = z.array(
  z.object({
    name: z.string(),
    post_count: z.number().int().nonnegative(),
    category: e621CategorySchema,
  })
);

/** What e621 puts in an error body: `{"success":false,"reason":...}` or `{"message":...}`. */
export const e621ErrorSchema = z.object({
  reason: z.string().optional(),
  message: z.string().optional(),
});

/**
 * `tag_aliases.json` and `tag_implications.json`: rows of `antecedent_name`, `consequent_name` and `status`.
 * Anything that is not a list (an empty result is not guaranteed to be `[]`) reads as no rows.
 */
export const e621RelationListSchema = z.union([
  z.array(z.object({ antecedent_name: z.string(), consequent_name: z.string(), status: z.string() })),
  z.unknown().transform((): { antecedent_name: string; consequent_name: string; status: string }[] => []),
]);

/** One row of a relations sweep. `created_at` carries an offset (`-05:00`), which `Date` reads. */
export const e621RelationRowSchema = z.object({
  id: z.number().int(),
  antecedent_name: z.string(),
  consequent_name: z.string(),
  status: z.string(),
  created_at: z.string().refine((value) => !Number.isNaN(Date.parse(value))),
});

/** `/db_exports.json`: one row per daily export. `checksum` is the SHA-256 of the `.csv.gz` file as served. */
export const e621ExportListSchema = z.array(
  z.object({
    name: z.string(),
    checksum: z.string().regex(/^[0-9a-f]{64}$/i),
    url: z.string().url(),
  })
);

// The catalog folds categories differently from the live tag endpoints above: the export is read for display and
// ranking, so species and lore are general (the code is kept as `source_category`), a contributor is credited as an
// artist, and an invalid tag is not a tag anyone can search by, so it is left out.
const exportCategoryByCode = new Map<number, TagCategory | null>([
  [0, "general"],
  [1, "artist"],
  [2, "artist"],
  [3, "copyright"],
  [4, "character"],
  [5, "general"],
  [6, null],
  [7, "meta"],
  [8, "general"],
]);

/** Null for a tag the catalog skips. A code e621 adds later reads as general rather than stopping the refresh. */
export function e621ExportCategory(code: number): TagCategory | null {
  return exportCategoryByCode.has(code) ? (exportCategoryByCode.get(code) ?? null) : "general";
}
