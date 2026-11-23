import type { SourceId } from "@/shared/api";

export const DEFAULT_SOURCE: SourceId = "danbooru";

/** `q` is the Query text; with `raw` it is the Source's own syntax and the API does not parse it. */
export type BrowseParams = { source: SourceId; q: string; raw: boolean };

/** The URL of the grid for a search. Defaults are left out so the plain feed is just `/`. */
export function browseHref({ source, q, raw }: Partial<BrowseParams>): string {
  const params = new URLSearchParams();

  if (q) {
    params.set("q", q);
  }

  if (raw) {
    params.set("raw", "1");
  }

  if (source && source !== DEFAULT_SOURCE) {
    params.set("source", source);
  }

  const query = params.toString();

  return query ? `/?${query}` : "/";
}

/** The detail route for a Post, carrying the search so the grid behind it keeps its contents. */
export function postHref(postId: string, params: Partial<BrowseParams>): string {
  const query = browseHref(params).replace(/^\//, "");

  return `/posts/${encodeURIComponent(postId)}${query}`;
}
