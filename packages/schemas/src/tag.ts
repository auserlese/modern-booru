import { z } from "zod";

export const tagCategorySchema = z.enum(["artist", "character", "copyright", "meta", "general"]);
export type TagCategory = z.infer<typeof tagCategorySchema>;

/** Category order for display: who made it, who is in it, what it is from, then the rest. */
export const tagCategoryOrder: readonly TagCategory[] = [
  "artist",
  "copyright",
  "character",
  "general",
  "meta",
];

export const tagSchema = z.object({
  /** The Source's own spelling, underscores included. The UI shows underscores as spaces. */
  name: z.string(),
  category: tagCategorySchema,
  /** Null when the Source did not report a count for this lookup (post lists only carry names). */
  postCount: z.number().int().nonnegative().nullable(),
});
export type Tag = z.infer<typeof tagSchema>;

/** How many Posts of a page carry a Tag, for the sidebar and the refine chips. */
export const tagCountSchema = tagSchema.pick({ name: true, category: true }).extend({
  count: z.number().int().positive(),
});
export type TagCount = z.infer<typeof tagCountSchema>;

export const tagListSchema = z.object({ items: z.array(tagSchema) });
export type TagList = z.infer<typeof tagListSchema>;
