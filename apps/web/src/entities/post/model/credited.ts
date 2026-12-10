import type { Post } from "~/shared/api";

/** The artist a Post names first, if its tags name one. */
export const artistOf = (post: Post) => post.tags.find((tag) => tag.category === "artist")?.name;

/**
 * Still images whose artist the tags name, one per artist, in list order: what an example may show, since every
 * piece in it is credited and no single artist fills it.
 */
export function creditedExamples(posts: readonly Post[]): Post[] {
  const seen = new Set<string>();

  return posts.filter((post) => {
    const artist = artistOf(post);

    if (post.kind !== "image" || artist === undefined || seen.has(artist)) {
      return false;
    }

    seen.add(artist);

    return true;
  });
}
