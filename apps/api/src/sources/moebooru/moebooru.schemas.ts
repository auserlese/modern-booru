import type { TagCategory } from "@nocturne/schemas";
import { z } from "zod";

// Moebooru's `post.json` and `tag.json`, as the open source builds them (Post::ApiMethods and Tag::ApiMethods).
// Only the fields we read are listed. A deleted post answers without its file URLs.

export const moebooruPostSchema = z.object({
  id: z.number().int().positive(),
  tags: z.string(),
  /** Unix seconds. */
  created_at: z.number(),
  score: z.number().int(),
  md5: z.string().optional(),
  file_size: z.number().int().nonnegative().optional(),
  file_ext: z.string().optional(),
  file_url: z.string().optional(),
  preview_url: z.string().optional(),
  /** The size of the preview file itself; `preview_width` is the box the site shows it in. */
  actual_preview_width: z.number().int().positive().optional(),
  actual_preview_height: z.number().int().positive().optional(),
  sample_url: z.string().optional(),
  sample_width: z.number().int().positive().optional(),
  sample_height: z.number().int().positive().optional(),
  rating: z.enum(["s", "q", "e"]),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  source: z.string().nullish(),
  status: z.string().optional(),
});
export type MoebooruPost = z.infer<typeof moebooruPostSchema>;

export const moebooruPostListSchema = z.array(moebooruPostSchema);

// The help lists 0 general, 1 artist, 3 copyright, 4 character. Codes 5 and 6 exist on the sites (circle, style, faults,
// depending on the site) but no document says which is which, so they read as general until someone verifies them.
const categoryByCode = new Map<number, TagCategory>([
  [0, "general"],
  [1, "artist"],
  [3, "copyright"],
  [4, "character"],
]);

export function moebooruCategory(code: number): TagCategory {
  return categoryByCode.get(code) ?? "general";
}

export const moebooruTagSchema = z.object({
  name: z.string(),
  count: z.number().int().nonnegative(),
  type: z.number().int(),
});

export const moebooruTagListSchema = z.array(moebooruTagSchema);

/** `{version, data}` where data is `<type>`<name>` ` per tag, aliases following as more backtick-wrapped tokens. */
export const moebooruSummarySchema = z.object({ data: z.string() });

export const moebooruErrorSchema = z.object({
  success: z.boolean().optional(),
  reason: z.string().optional(),
});
