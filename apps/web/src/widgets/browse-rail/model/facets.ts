import type { TagCategory, TagCount } from "~/shared/api";

/** The most common tags per group; a group of a thousand is not something to browse in a sidebar. */
export const FACETS_PER_GROUP = 40;

export type Facet = { name: string; category: TagCategory; count: number };

/** The tags of the posts on screen, most common first, so the sidebar offers what this search is made of. */
export function facetsOf(counts: readonly TagCount[]): Record<TagCategory, Facet[]> {
  const groups: Record<TagCategory, Facet[]> = {
    artist: [],
    character: [],
    copyright: [],
    general: [],
    meta: [],
  };

  for (const facet of counts) {
    groups[facet.category].push({ ...facet });
  }

  for (const list of Object.values(groups)) {
    list.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    list.length = Math.min(list.length, FACETS_PER_GROUP);
  }

  return groups;
}
