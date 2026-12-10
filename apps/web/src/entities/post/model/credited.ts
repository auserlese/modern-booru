import type { Post } from "~/shared/api";

/** The artist a Post names first, if its tags name one. */
export const artistOf = (post: Post) => post.tags.find((tag) => tag.category === "artist")?.name;

/**
 * What makes two Posts the same piece for an example: their artist, or, on a board that tags none, their board and
 * size, since a repost of an image keeps its exact pixel size.
 */
const pieceOf = (post: Post) =>
  artistOf(post) ?? `${post.source} ${String(post.width)}x${String(post.height)}`;

/**
 * Still images for an example, one per artist, in list order, so no single artist fills it. A Post whose board does
 * not tag its artist stays, credited by its page on that board instead.
 */
export function creditedExamples(posts: readonly Post[]): Post[] {
  const seen = new Set<string>();

  return posts.filter((post) => {
    const piece = pieceOf(post);

    if (post.kind !== "image" || seen.has(piece)) {
      return false;
    }

    seen.add(piece);

    return true;
  });
}
