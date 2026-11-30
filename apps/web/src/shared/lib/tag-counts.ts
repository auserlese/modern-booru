import type { TagCount } from "~/shared/api";

/** The tag counts of several pages added together, so a list of pages counts like one page. */
export function mergeTagCounts(pages: readonly { tagCounts: readonly TagCount[] }[] | undefined): TagCount[] {
  const merged = new Map<string, TagCount>();

  for (const page of pages ?? []) {
    for (const tag of page.tagCounts) {
      const known = merged.get(tag.name);

      if (known) {
        known.count += tag.count;
      } else {
        merged.set(tag.name, { ...tag });
      }
    }
  }

  return [...merged.values()];
}
