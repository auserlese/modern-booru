import type { TagCategory } from "@/shared/api";
import { m } from "@/shared/i18n";

/** Class names are written out in full so Tailwind sees them. */
export const categoryText: Record<TagCategory, string> = {
  artist: "text-tag-artist",
  character: "text-tag-character",
  copyright: "text-tag-copyright",
  meta: "text-tag-meta",
  general: "text-tag-general",
};

export const categoryDot: Record<TagCategory, string> = {
  artist: "bg-tag-artist",
  character: "bg-tag-character",
  copyright: "bg-tag-copyright",
  meta: "bg-tag-meta",
  general: "bg-tag-general",
};

export const categoryLabel: Record<TagCategory, () => string> = {
  artist: m.tag_category_artist,
  character: m.tag_category_character,
  copyright: m.tag_category_copyright,
  meta: m.tag_category_meta,
  general: m.tag_category_general,
};

/** Who made it, what it is from, who is in it, then the rest. */
export const categoryOrder: readonly TagCategory[] = [
  "artist",
  "copyright",
  "character",
  "general",
  "meta",
];
