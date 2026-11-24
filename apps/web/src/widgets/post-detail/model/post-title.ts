import type { Post } from "@/shared/api";

type Tagged = Pick<Post, "tags">;

/** The first tag of a category, spaces for underscores. */
function firstOf(post: Tagged, category: "artist" | "character" | "copyright") {
  return post.tags.find((tag) => tag.category === category)?.name ?? null;
}

/**
 * Sources give a Post no title, so the heading is the first character it shows, else the first series, else null
 * (the caller falls back to the id).
 */
export function postTitle(post: Tagged): string | null {
  const name = firstOf(post, "character") ?? firstOf(post, "copyright");

  return name === null ? null : name.replaceAll("_", " ");
}

/** Artists and the first series, the line under the title. */
export function postCredits(post: Tagged) {
  const artists = post.tags.filter((tag) => tag.category === "artist").map((tag) => tag.name);
  const series = firstOf(post, "copyright");

  return { artists, series };
}
