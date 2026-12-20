import type { TagCount } from "~/shared/api";

const MAX_SUGGESTED = 12;
/** A tag on one post of the page says nothing about what goes with the search. */
const MIN_COUNT = 2;

/** The tags most common among the loaded Posts that the search does not name yet, for adding without typing. */
export function suggestedTags(
  counts: readonly TagCount[],
  inQuery: ReadonlySet<string>
): Pick<TagCount, "name" | "category">[] {
  return counts
    .filter(({ name, count }) => !inQuery.has(name) && count >= MIN_COUNT)
    .toSorted((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, MAX_SUGGESTED)
    .map(({ name, category }) => ({ name, category }));
}
