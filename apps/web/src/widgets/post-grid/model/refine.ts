import type { TagCount } from "~/shared/api";

/** Fewest posts a strip needs: fewer says nothing about what goes with the search. */
export const REFINE_MIN_POSTS = 6;
const REFINE_MAX_CHIPS = 14;
const REFINE_MIN_COUNT = 2;
/** A tag on nearly every post narrows nothing. */
const REFINE_MAX_SHARE = 0.9;

export type RefineChip = { tag: Pick<TagCount, "name" | "category">; share: number };

/**
 * The tags that go with what is on screen: the most common ones among the loaded Posts that the search does not
 * name already, on at least two Posts and not on nearly all of them. `counts` is what the pages say, `posts` how
 * many Posts they hold.
 */
export function refineChips(counts: readonly TagCount[], posts: number, inQuery: ReadonlySet<string>): RefineChip[] {
  if (posts < REFINE_MIN_POSTS) {
    return [];
  }

  return counts
    .filter(({ name, count }) => !inQuery.has(name) && count >= REFINE_MIN_COUNT && count / posts < REFINE_MAX_SHARE)
    .toSorted((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, REFINE_MAX_CHIPS)
    .map(({ name, category, count }) => ({ tag: { name, category }, share: count / posts }));
}
