import type { Post, PostCard, PostCardMine, TagCategory, TagCount } from "@unibooru/schemas";
import { tagCategoryOrder } from "@unibooru/schemas";

/** Tags kept per category in a page's counts: more than a sidebar or the refine chips can show. */
const COUNTED_PER_CATEGORY = 40;

/** The tile's slice of a Post, with the viewer's own state on it. The rest is the detail view's, and comes with it. */
export function toCard(post: Post, mine: PostCardMine | null): PostCard {
  const { renditions, tags, ...rest } = post;
  const { createdAt: _createdAt, originUrl: _originUrl, pageUrl: _pageUrl, ...card } = rest;
  const first = (category: TagCategory) => tags.find((tag) => tag.category === category)?.name ?? null;

  return {
    ...card,
    artist: first("artist"),
    character: first("character"),
    // Only a visitor has no `mine`; their Blacklist is in the browser and needs the names to match.
    tagNames: mine === null ? tags.map((tag) => tag.name) : null,
    renditions: {
      thumb: renditions.thumb,
      poster: renditions.poster,
      placeholder: renditions.placeholder,
      animated: post.kind === "gif" ? renditions.display : null,
    },
    mine,
  };
}

/** How many of these Posts carry each tag, the most common first, at most `COUNTED_PER_CATEGORY` of each category. */
export function tagCountsOf(posts: readonly Post[]): TagCount[] {
  const counts = new Map<string, TagCount>();

  for (const post of posts) {
    for (const tag of new Map(post.tags.map((candidate) => [candidate.name, candidate])).values()) {
      const known = counts.get(tag.name);

      if (known) {
        known.count += 1;
      } else {
        counts.set(tag.name, { name: tag.name, category: tag.category, count: 1 });
      }
    }
  }

  return tagCategoryOrder.flatMap((category) =>
    [...counts.values()]
      .filter((tag) => tag.category === category)
      .toSorted((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, COUNTED_PER_CATEGORY)
  );
}
