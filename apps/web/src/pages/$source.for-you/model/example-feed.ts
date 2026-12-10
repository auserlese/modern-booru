import type { Post } from "~/shared/api";

/** Why a pick is in the feed, as the For You answer says it. */
export type PickReason = { because: string[]; explore: boolean };

/** A For You page as it would look for someone who hearted these Posts: the tags they lean toward, and each pick's reason. */
export type ExampleFeed = {
  likes: { name: string }[];
  picks: { post: Post; reason: PickReason }[];
};

const MAX_PICKS = 12;
const MAX_LIKES = 8;
const MAX_SERIES = 3;

// General tags that would read oddly as a taste: head counts, framing, and body descriptions.
const UNTELLING = /^(\d+\+?(girl|boy|other)s?|solo|solo_focus|multiple_.*|looking_.*|.*(breast|cleavage|thigh|ass|navel|panties|underwear|nipple|bare_|skin|leotard|swimsuit|bikini|lingerie|pantyhose|leg|feet|foot).*)$/;

const namesOf = (post: Post, category: string) =>
  post.tags.filter((tag) => tag.category === category).map((tag) => tag.name);

/** Most frequent first; ties keep the order the names were first seen in. */
function byCount(names: string[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();

  for (const name of names) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  return [...counts].map(([name, count]) => ({ name, count })).toSorted((a, b) => b.count - a.count);
}

/**
 * Builds the example from real Posts: the series and the general tags they share stand in for a taste, and each pick
 * is "because" of its own series and one of those tags, the way the feed explains a pick. A Post that shares none is
 * labeled as exploration, as the feed does.
 */
export function exampleFeed(posts: readonly Post[]): ExampleFeed {
  const shown = posts.filter((post) => post.kind === "image").slice(0, MAX_PICKS);
  const series = byCount(shown.flatMap((post) => namesOf(post, "copyright"))).slice(0, MAX_SERIES);
  const general = byCount(
    shown.flatMap((post) => namesOf(post, "general").filter((name) => !UNTELLING.test(name)))
  ).filter((tag) => tag.count > 1);
  const likes = [...series, ...general].slice(0, MAX_LIKES).map(({ name }) => ({ name }));
  const liked = new Set(likes.map((tag) => tag.name));

  return {
    likes,
    picks: shown.map((post) => {
      const because = [
        namesOf(post, "copyright").find((name) => liked.has(name)),
        namesOf(post, "general").find((name) => liked.has(name)),
      ].filter((name) => name !== undefined);

      return { post, reason: { because, explore: because.length === 0 } };
    }),
  };
}
