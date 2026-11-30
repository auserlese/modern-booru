import type { TagCategory } from "@unibooru/schemas";
import { z } from "zod";

// Only the fields we read. Everything is parsed at this boundary; the rest of the code trusts the normalized models.

const variantSchema = z.object({
  type: z.string(),
  url: z.url(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  file_ext: z.string(),
});

export const danbooruPostSchema = z.object({
  id: z.number().int(),
  created_at: z.iso.datetime({ offset: true }),
  score: z.number().int(),
  fav_count: z.number().int().nonnegative(),
  rating: z.enum(["g", "s", "q", "e"]),
  image_width: z.number().int().positive(),
  image_height: z.number().int().positive(),
  file_ext: z.string(),
  source: z.string().nullish(),
  pixiv_id: z.number().int().nullish(),
  tag_string_artist: z.string(),
  tag_string_character: z.string(),
  tag_string_copyright: z.string(),
  tag_string_meta: z.string(),
  tag_string_general: z.string(),
  // Absent on posts an anonymous user may not see (banned, gold-only).
  file_url: z.url().optional(),
  large_file_url: z.url().optional(),
  preview_file_url: z.url().optional(),
  file_size: z.number().int().positive().optional(),
  media_asset: z
    .object({
      variants: z.array(variantSchema).optional(),
      duration: z.number().nonnegative().nullish(),
      file_size: z.number().int().positive().optional(),
    })
    .optional(),
});
export type DanbooruPost = z.infer<typeof danbooruPostSchema>;

export const danbooruPostListSchema = z.array(danbooruPostSchema);

// Danbooru's own category ids.
const categoryByCode = new Map<number, TagCategory>([
  [0, "general"],
  [1, "artist"],
  [3, "copyright"],
  [4, "character"],
  [5, "meta"],
]);

export const danbooruCategorySchema = z
  .number()
  .int()
  .transform((code): TagCategory => categoryByCode.get(code) ?? "general");

export const danbooruTagSchema = z.object({
  name: z.string(),
  category: danbooruCategorySchema,
  post_count: z.number().int().nonnegative(),
});

export const danbooruTagListSchema = z.array(danbooruTagSchema);

/** A tag row of the catalog scan; the id is the cursor the next page continues from. */
export const danbooruCatalogRowSchema = danbooruTagSchema.extend({ id: z.number().int() });

export const danbooruAutocompleteSchema = z.array(
  z.object({
    value: z.string(),
    category: danbooruCategorySchema.optional(),
    post_count: z.number().int().nonnegative().optional(),
  })
);

export const danbooruErrorSchema = z.object({
  error: z.string().optional(),
  message: z.string().optional(),
});

export const danbooruRelationListSchema = z.array(
  z.object({ antecedent_name: z.string(), consequent_name: z.string(), status: z.string() })
);

/** A row of the relation sweep; the id is the cursor the next page continues from. */
export const danbooruRelationRowSchema = z.object({
  id: z.number().int(),
  antecedent_name: z.string(),
  consequent_name: z.string(),
  created_at: z.iso.datetime({ offset: true }),
});
