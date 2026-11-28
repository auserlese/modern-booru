import type { Post, Tag } from "~/shared/api";

/** Fewest posts a strip needs: fewer says nothing about what goes with the search. */
export const REFINE_MIN_POSTS = 6;
const REFINE_MAX_CHIPS = 14;
const REFINE_MIN_COUNT = 2;
/** A tag on nearly every post narrows nothing. */
const REFINE_MAX_SHARE = 0.9;

export type RefineChip = { tag: Tag; share: number };

/**
 * The tags that go with what is on screen: the most common ones among the loaded Posts that the search does not
 * name already, on at least two Posts and not on nearly all of them.
 */
export function refineChips(posts: readonly Pick<Post, "tags">[], inQuery: ReadonlySet<string>): RefineChip[] {
  if (posts.length < REFINE_MIN_POSTS) {
    return [];
  }

  const counts = new Map<string, { tag: Tag; count: number }>();

  for (const post of posts) {
    for (const tag of post.tags) {
      if (!inQuery.has(tag.name)) {
        const seen = counts.get(tag.name);

        counts.set(tag.name, { tag, count: (seen?.count ?? 0) + 1 });
      }
    }
  }

  return [...counts.values()]
    .filter(({ count }) => count >= REFINE_MIN_COUNT && count / posts.length < REFINE_MAX_SHARE)
    .toSorted((a, b) => b.count - a.count || a.tag.name.localeCompare(b.tag.name))
    .slice(0, REFINE_MAX_CHIPS)
    .map(({ tag, count }) => ({ tag, share: count / posts.length }));
}
